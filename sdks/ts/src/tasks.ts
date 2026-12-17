import type { Context } from './types'

import { execute as hostExecute } from './host'

interface TaskSummary {
  task: { id: string, revision: number, status: string }
}

function readTask(reply: unknown, failure: string): TaskSummary {
  const data = reply as { task?: { id?: unknown, revision?: unknown, status?: unknown } } | null | undefined
  if (data === null || typeof data !== 'object' || Array.isArray(data)
    || data.task === null || typeof data.task !== 'object' || Array.isArray(data.task)
    || typeof data.task.id !== 'string' || typeof data.task.revision !== 'number'
    || typeof data.task.status !== 'string') {
    throw new Error(failure)
  }

  return { task: { id: data.task.id, revision: data.task.revision, status: data.task.status } }
}

/**
 * Creates a task through the platform task service.
 *
 * The task is assigned to the user the action is running as. The platform
 * creates both the task and its first message ids.
 */
export async function create(
  options: { taskTypeId: string, title: string, input: Record<string, unknown> },
  context: Context,
): Promise<{ task: { id: string, revision: number, status: string } }> {
  if (typeof options.taskTypeId !== 'string' || options.taskTypeId.trim() === '') {
    throw new Error('taskTypeId is required for task creation')
  }
  if (typeof options.title !== 'string' || options.title.trim() === '') {
    throw new Error('title is required for task creation')
  }
  if (options.input === null || typeof options.input !== 'object' || Array.isArray(options.input)) {
    throw new Error('input must be an object for task creation')
  }

  const response = await hostExecute('action:tasks/create', {
    input: options.input,
    task_type_id: options.taskTypeId,
    title: options.title,
  }, context)

  if (!response.ok) {
    throw new Error(response.error?.message ?? 'Task creation failed')
  }

  return readTask(response.data, 'Task creation response was not understood')
}

/**
 * Wakes one task of the calling app with a short note.
 *
 * The task's agent reads the note as information from outside, not as a
 * person's instruction. The note acts for the task's own person: the platform
 * takes the app and the user from the run, never from the call.
 *
 * `source` names what the note is about, in the app's words, for example a
 * change order and its revision. The same task and source are delivered once:
 * sending it again wakes nothing. A completed task is reopened by a note; a
 * cancelled or failed task refuses it. Only the calling app's own tasks can be
 * signalled; any other task is refused as unavailable.
 */
export async function signal(
  options: { taskId: string, source: string, content: string },
  context: Context,
): Promise<TaskSummary> {
  for (const name of ['taskId', 'source', 'content'] as const) {
    const value: unknown = options[name]
    if (typeof value !== 'string' || value.trim() === '') {
      throw new Error(`${name} is required to signal a task`)
    }
  }

  const response = await hostExecute('action:tasks/signal', {
    content: options.content,
    source: options.source,
    task_id: options.taskId,
  }, context)

  if (!response.ok) {
    throw new Error(response.error?.message ?? 'Task signal failed')
  }

  return readTask(response.data, 'Task signal response was not understood')
}
