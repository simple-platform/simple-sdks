//! Creating tasks, and signalling them, from a server action.
//!
//! The platform assigns the task to the user the action is running as and
//! creates the task and first-message ids. An action that must not start the
//! same work twice checks its own record before calling [`create`].

use serde::Deserialize;
use serde_json::{json, Value};

use crate::codes::Code;
use crate::error::{Error, Fault};
use crate::host;

/// The task returned after creation.
#[derive(Clone, Debug, Deserialize, PartialEq, Eq)]
pub struct Task {
    /// The platform-generated task identifier.
    pub id: String,
    /// The task's current revision.
    pub revision: u64,
    /// The task's current status.
    pub status: String,
}

/// The result of creating a task.
#[derive(Clone, Debug, Deserialize, PartialEq, Eq)]
pub struct CreateResult {
    /// The created task.
    pub task: Task,
}

/// Create a task for the user the server action is running as.
///
/// `input` must be a JSON object. The platform assigns both generated ids.
/// Check the action's own record first if it must not start the same work
/// twice.
pub fn create(task_type_id: &str, title: &str, input: Value) -> Result<CreateResult, Error> {
    if task_type_id.trim().is_empty() {
        return Err(Error::invalid(
            "task_type_id is required for task creation.",
        ));
    }
    if title.trim().is_empty() {
        return Err(Error::invalid("title is required for task creation."));
    }
    if !input.is_object() {
        return Err(Error::invalid("input must be an object for task creation."));
    }

    let data = host::transport()?.call(
        "action:tasks/create".to_string(),
        json!({
            "task_type_id": task_type_id,
            "title": title,
            "input": input,
        }),
    )?;

    serde_json::from_value(data).map_err(|cause| {
        Error::Host(Fault::new(
            Code::unspecified(),
            format!("Task creation returned an unreadable response: {cause}"),
        ))
    })
}

/// The result of signalling a task.
#[derive(Clone, Debug, Deserialize, PartialEq, Eq)]
pub struct SignalResult {
    /// The signalled task.
    pub task: Task,
}

/// Wake one task of the calling app with a short note.
///
/// The task's agent reads the note as information from outside, not as a
/// person's instruction. The note acts for the task's own person: the platform
/// takes the app and the user from the run, never from the call.
///
/// `source` names what the note is about, in the app's words, for example a
/// change order and its revision. The same task and source are delivered once:
/// sending it again wakes nothing. A completed task is reopened by a note; a
/// cancelled or failed task refuses it. Any task that is not the calling
/// app's own is refused as unavailable.
pub fn signal(task_id: &str, source: &str, content: &str) -> Result<SignalResult, Error> {
    for (name, value) in [
        ("task_id", task_id),
        ("source", source),
        ("content", content),
    ] {
        if value.trim().is_empty() {
            return Err(Error::invalid(format!(
                "{name} is required to signal a task."
            )));
        }
    }

    let data = host::transport()?.call(
        "action:tasks/signal".to_string(),
        json!({
            "task_id": task_id,
            "source": source,
            "content": content,
        }),
    )?;

    serde_json::from_value(data).map_err(|cause| {
        Error::Host(Fault::new(
            Code::unspecified(),
            format!("Task signal returned an unreadable response: {cause}"),
        ))
    })
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::{create, signal, CreateResult, SignalResult, Task};
    use crate::{testing, Error};

    #[test]
    fn creates_a_task_and_returns_the_platform_task() {
        let session = testing::install(|name, params| {
            assert_eq!(name, "action:tasks/create");
            assert_eq!(
                params,
                json!({
                    "task_type_id": "TTY000003",
                    "title": "Review the invoice",
                    "input": { "invoice_id": "INV000017" },
                })
            );
            Ok(json!({ "task": { "id": "TASK000042", "revision": 0, "status": "queued" } }))
        });

        let result = create(
            "TTY000003",
            "Review the invoice",
            json!({ "invoice_id": "INV000017" }),
        )
        .unwrap();

        assert_eq!(
            result,
            CreateResult {
                task: Task {
                    id: "TASK000042".to_string(),
                    revision: 0,
                    status: "queued".to_string(),
                },
            }
        );
        assert_eq!(session.calls().len(), 1);
        assert_eq!(session.calls()[0].name, "action:tasks/create");
        assert_eq!(
            session.calls()[0].params,
            json!({
                "task_type_id": "TTY000003",
                "title": "Review the invoice",
                "input": { "invoice_id": "INV000017" },
            })
        );
        assert_eq!(
            session.calls()[0]
                .params
                .as_object()
                .unwrap()
                .keys()
                .cloned()
                .collect::<Vec<_>>(),
            ["input", "task_type_id", "title"]
        );
    }

    #[test]
    fn an_empty_task_type_id_is_refused_before_anything_is_sent() {
        let session = testing::install(|_name, _params| Ok(json!({ "task": {} })));

        let error = create("  ", "Review", json!({})).unwrap_err();

        assert_eq!(error.code().as_str(), "INVALID_TOOL_INPUT");
        assert!(session.calls().is_empty());
    }

    #[test]
    fn an_empty_title_is_refused_before_anything_is_sent() {
        let session = testing::install(|_name, _params| Ok(json!({ "task": {} })));

        let error = create("TTY000003", "", json!({})).unwrap_err();

        assert_eq!(error.code().as_str(), "INVALID_TOOL_INPUT");
        assert!(session.calls().is_empty());
    }

    #[test]
    fn a_non_object_input_is_refused_before_anything_is_sent() {
        let session = testing::install(|_name, _params| Ok(json!({ "task": {} })));

        let error = create("TTY000003", "Review", json!([])).unwrap_err();

        assert_eq!(error.code().as_str(), "INVALID_TOOL_INPUT");
        assert!(session.calls().is_empty());
    }

    #[test]
    fn a_task_service_refusal_preserves_the_host_message() {
        let _session =
            testing::install(|_name, _params| Err(Error::failed("TASK_INPUT_INVALID: /title")));

        let error = create("TTY000003", "Review", json!({})).unwrap_err();

        assert!(matches!(error, Error::Host(_)));
        assert_eq!(
            error.message(),
            "action:tasks/create failed: TASK_INPUT_INVALID: /title"
        );
    }

    #[test]
    fn signals_a_task_and_returns_the_platform_task() {
        let session = testing::install(|name, params| {
            assert_eq!(name, "action:tasks/signal");
            assert_eq!(
                params,
                json!({
                    "task_id": "TASK000042",
                    "source": "change-order:CO-7:rev-2",
                    "content": "Revision 2 was approved",
                })
            );
            Ok(json!({ "task": { "id": "TASK000042", "revision": 3, "status": "queued" } }))
        });

        let result = signal(
            "TASK000042",
            "change-order:CO-7:rev-2",
            "Revision 2 was approved",
        )
        .unwrap();

        assert_eq!(
            result,
            SignalResult {
                task: Task {
                    id: "TASK000042".to_string(),
                    revision: 3,
                    status: "queued".to_string(),
                },
            }
        );
        assert_eq!(session.calls().len(), 1);
        assert_eq!(session.calls()[0].name, "action:tasks/signal");
        assert_eq!(
            session.calls()[0]
                .params
                .as_object()
                .unwrap()
                .keys()
                .cloned()
                .collect::<Vec<_>>(),
            ["content", "source", "task_id"]
        );
    }

    #[test]
    fn an_empty_signal_task_id_is_refused_before_anything_is_sent() {
        let session = testing::install(|_name, _params| Ok(json!({ "task": {} })));

        let error = signal("  ", "change-order:CO-7", "A note").unwrap_err();

        assert_eq!(error.code().as_str(), "INVALID_TOOL_INPUT");
        assert!(error
            .message()
            .contains("task_id is required to signal a task."));
        assert!(session.calls().is_empty());
    }

    #[test]
    fn an_empty_signal_source_is_refused_before_anything_is_sent() {
        let session = testing::install(|_name, _params| Ok(json!({ "task": {} })));

        let error = signal("TASK000042", "", "A note").unwrap_err();

        assert_eq!(error.code().as_str(), "INVALID_TOOL_INPUT");
        assert!(error
            .message()
            .contains("source is required to signal a task."));
        assert!(session.calls().is_empty());
    }

    #[test]
    fn an_empty_signal_content_is_refused_before_anything_is_sent() {
        let session = testing::install(|_name, _params| Ok(json!({ "task": {} })));

        let error = signal("TASK000042", "change-order:CO-7", " ").unwrap_err();

        assert_eq!(error.code().as_str(), "INVALID_TOOL_INPUT");
        assert!(error
            .message()
            .contains("content is required to signal a task."));
        assert!(session.calls().is_empty());
    }

    #[test]
    fn a_signal_refusal_preserves_the_host_message() {
        let _session = testing::install(|_name, _params| {
            Err(Error::failed(
                "TASK_ACCESS_DENIED: The task is unavailable.",
            ))
        });

        let error = signal("TASK000042", "change-order:CO-7", "A note").unwrap_err();

        assert!(matches!(error, Error::Host(_)));
        assert_eq!(
            error.message(),
            "action:tasks/signal failed: TASK_ACCESS_DENIED: The task is unavailable."
        );
    }

    #[test]
    fn an_unreadable_signal_reply_is_refused() {
        let _session = testing::install(|_name, _params| Ok(json!({})));

        let error = signal("TASK000042", "change-order:CO-7", "A note").unwrap_err();

        assert!(error
            .message()
            .contains("Task signal returned an unreadable response"));
    }
}
