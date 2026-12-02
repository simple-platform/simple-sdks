/**
 * @file Simple Platform AI SDK
 *
 * This module provides a high-level, developer-friendly interface for interacting
 * with the platform's powerful, asynchronous AI engine. It abstracts away the
 * underlying complexity of calling the trusted `ai-orchestrator` primitive,
 * handling payload construction and response transformation automatically.
 *
 * This makes AI a first-class, reusable primitive, available to any developer
 * in any logic module they build on the Simple platform.
 */
import type { Context, DocumentHandle } from './types'

import { execute as hostExecute } from './host'

// ============================================================================
// AI API Types (The Developer-Facing Contract)
// ============================================================================

// --- JSON Schema Type System (Discriminated Union) ---

/**
 * Base properties common to all JSON Schema definitions.
 */
interface JSONSchemaBase {
  description?: string
}

/**
 * JSON Schema definition for a string type.
 */
export interface JSONSchemaString extends JSONSchemaBase {
  format?: 'date' | 'date-time' | 'email' | 'uri'
  maxLength?: number
  minLength?: number
  pattern?: string
  type: 'string'
}

/**
 * JSON Schema definition for a number or integer type.
 */
export interface JSONSchemaNumber extends JSONSchemaBase {
  exclusiveMaximum?: number
  exclusiveMinimum?: number
  maximum?: number
  minimum?: number
  multipleOf?: number
  type: 'integer' | 'number'
}

/**
 * JSON Schema definition for a boolean type.
 */
export interface JSONSchemaBoolean extends JSONSchemaBase {
  type: 'boolean'
}

/**
 * JSON Schema definition for an object type.
 */
export interface JSONSchemaObject extends JSONSchemaBase {
  properties: Record<string, JSONSchema>
  required?: string[]
  type: 'object'
}

/**
 * JSON Schema definition for an array type.
 */
export interface JSONSchemaArray extends JSONSchemaBase {
  items: JSONSchema
  maxItems?: number
  minItems?: number
  type: 'array'
}

/**
 * A discriminated union representing a complete and strongly-typed JSON Schema.
 * This provides developers with precise autocompletion and type-checking.
 */
export type JSONSchema
  = | JSONSchemaArray
    | JSONSchemaBoolean
    | JSONSchemaNumber
    | JSONSchemaObject
    | JSONSchemaString

/**
 * A stored file handed to an AI operation, together with what should be done
 * with it.
 *
 * A PDF travels to the model as a PDF, because the model reads one: its tables,
 * its layout and its figures survive the trip, and none of them survive being
 * turned into text. Asking for text is therefore opt-in.
 *
 * The page range and `deliver_as` are two questions, asked in that order. The
 * range says WHICH DOCUMENT the call is about: those pages are taken out of
 * the PDF first, and everything after that is about them and nothing else.
 * `deliver_as` then says how that document should reach the model.
 *
 * Refused, before the file is read or anything is spent:
 * - `first_page` or `last_page` on anything that is not a PDF;
 * - one of the pair without the other, a `first_page` below 1, a `last_page`
 *   before `first_page`, or either one not a whole number;
 * - a range that runs past the end of the document;
 * - `deliver_as: 'text'` on an image, which is not read as text;
 * - `deliver_as: 'document'` on a Word, Excel, PowerPoint, CSV, RTF or text
 *   file,
 *   which only ever travels as text.
 *
 * A page with no usable text of its own — a scan, or text that reads as noise
 * — is read from its image instead, and that text stands in its place, marked
 * `[Transcribed from the page image.]` under its page label. Only if that
 * reading fails are the pages asked for sent as a PDF, so an answer is never
 * built on text with a hole in it. The answer's `metadata.delivery` says which
 * happened.
 *
 * Pages asked for as text arrive numbered from 1, because by then they are a
 * document of their own. A line above them says which pages of which document
 * they were, rather than the numbers being rewritten inside the text: a page
 * number printed in a header or a cross-reference cannot be told apart from a
 * page label, so editing them would corrupt the document's own words.
 */
export type AIDocumentInput = DocumentHandle & {
  /** The first page to use, counted from 1. Named with `last_page`. PDF only. */
  first_page?: number

  /** The last page to use, included. Named with `first_page`. PDF only. */
  last_page?: number

  /**
   * How the document reaches the model: `'document'`, the default, sends the
   * document itself; `'text'` sends the text the platform reads out of it.
   *
   * Both answers are sayable, so the default can be written down rather than
   * left to the absence of a key.
   */
  deliver_as?: 'document' | 'text'
}

/**
 * A set of common configuration options shared across all AI operations.
 * This adheres to the DRY principle, ensuring a consistent API surface.
 */
export interface AICommonOptions {
  /**
   * The kind of model to use for this execution.
   * Example: "medium", "large".
   * If omitted, the platform chooses a sensible default model.
   */
  model?: 'large' | 'lite' | 'medium' | 'xl'

  /** A natural language prompt to guide the AI's process. */
  prompt: string

  /**
   * If true, forces the AI to provide a detailed, multi-step reasoning
   * process in the generated output. Defaults to true.
   */
  reasoning?: boolean

  /**
   * If true, forces the AI to re-process the input, ignoring
   * any previously cached results in the AI Memcache. Defaults to false.
   */
  regenerate?: boolean

  /**
   * (Optional) A system prompt to define the AI's role, personality, or
   * high-level instructions for the entire task.
   */
  systemPrompt?: string

  /**
   * (Optional) The maximum time in milliseconds to wait for the AI operation.
   * If this timeout is exceeded, the promise will reject. Defaults to 30,000ms.
   */
  timeout?: number

  /**
   * Selects the reader for scanned pages; omission or `standard` preserves the default.
   * `precise` costs more and suits exact characters (codes, part numbers); text pages are unaffected.
   */
  transcription?: 'standard' | 'precise'
}

/**
 * The configuration options for an AI `extract` operation.
 * Extends the common options with a required `schema`.
 */
export interface AIExtractOptions extends AICommonOptions {
  /**
   * The desired JSON schema of the output. This provides a strong contract
   * for the AI to follow when generating its response.
   */
  schema: JSONSchema
}

/**
 * The configuration options for an AI `summarize` operation.
 * Extends the common options. No additional properties are needed.
 */
export interface AISummarizeOptions extends AICommonOptions { }

/**
 * Configuration options for the withdrawn `transcribe`.
 * Extends common options but excludes `prompt` as it's generated internally.
 */
export interface AITranscribeOptions extends Omit<AICommonOptions, 'prompt'> {
  /**
   * If true, includes timestamps in the transcript (format: [MM:SS]).
   * Only applicable when `includeTranscript` is true.
   */
  includeTimestamps?: boolean

  /**
   * If true, includes the full transcript in the response.
   * At least one of `includeTranscript` or `summarize` must be true.
   */
  includeTranscript?: boolean

  /**
   * Participant identification configuration:
   * - `true`: Auto-detect participants and label as "Participant 1", "Participant 2", etc.
   * - `string[]`: Array of participant names/roles to identify (e.g., ['Customer', 'Agent'])
   * - `undefined`: No participant identification (default)
   *
   * When provided, the transcript will include participant labels for each segment.
   */
  participants?: boolean | string[]

  /**
   * If true, includes a summary of the audio/video content.
   * At least one of `includeTranscript` or `summarize` must be true.
   */
  summarize?: boolean
}

/**
 * A PDF whose pages are to be transcribed, and optionally which of them.
 *
 * `first_page` and `last_page` work as they do for any AI operation: counted
 * from 1, both ends included, named together or not at all, and cut out first.
 * `deliver_as` has no meaning here, because the pages are answered as text.
 */
export type AITranscribePagesInput = DocumentHandle & Omit<AIDocumentInput, 'deliver_as' | keyof DocumentHandle>

/**
 * Configuration options for `transcribePages`. There is no prompt and no
 * reasoning switch: the instructions are the platform's, and every page is
 * read at the platform's own accuracy-first effort.
 */
export interface AITranscribePagesOptions {
  /**
   * If true, runs the operation again rather than serving its kept answer.
   * A page already read is still served from its kept read, which is tied to
   * this version of the file and to the platform's instructions.
   */
  regenerate?: boolean

  /** (Optional) The maximum time in milliseconds to wait for the operation. */
  timeout?: number

  /**
   * Selects the reader for scanned pages; omission or `standard` preserves the default.
   * `precise` costs more and suits exact characters (codes, part numbers); text pages are unaffected.
   */
  transcription?: 'standard' | 'precise'
}

/**
 * One page's transcription, or why it has none. Pages are numbered in the
 * original document.
 */
export type AIPageTranscription
  = | {
    /** Why the page could not be read. No partial text is given. */
    error: string

    /** The page's number in the original document. */
    page: number
  }
  | {
    /** The page's number in the original document. */
    page: number

    /**
     * The page's text as read from its image: verbatim markdown, in reading
     * order, tables as markdown tables, `[illegible]` where a word could not
     * be read. An empty string is a read that found the page blank.
     */
    text: string
  }

/**
 * The response of `transcribePages`.
 */
export interface AITranscriptionResult {
  /** Every page of the document, or of the range, that has no usable text layer. */
  data: { pages: AIPageTranscription[] }

  /**
   * The operation's metadata. Its token counts are zero: each page read is
   * charged where it was made, once, whichever operation asked for it.
   */
  metadata: AIExecutionResult['metadata']
}

/**
 * Options for searching faces within the Face Engine.
 */
export interface AIFaceSearchOptions {
  /**
   * Maximum number of matches to return.
   * Defaults to 5.
   */
  maxFaces?: number

  /**
   * Minimum similarity percentage (0-100) required for a match.
   * Defaults to 85.0.
   */
  similarityThreshold?: number
}

/** Options for a summary added to each web page. */
export interface AIWebSummaryOptions {
  /** A topic to focus the summary on. */
  focus?: string

  /** A JSON Schema describing the summary. */
  schema?: JSONSchemaObject
}

/** Options for finding pages on the web. */
export interface AISearchWebOptions {
  limit?: number
  depth?: 'fast' | 'standard' | 'deep'
  kind?: 'company' | 'person' | 'news' | 'publication' | 'personal_site' | 'financial_report'
  sites?: string[]
  skipSites?: string[]
  publishedAfter?: string
  publishedBefore?: string
  country?: string
  freshWithinHours?: number
  fullText?: boolean
  focus?: string
  summary?: true | AIWebSummaryOptions
  schema?: JSONSchemaObject
}

/** Options for reading pages from their addresses. */
export interface AIParseWebOptions {
  fullText?: boolean
  focus?: string
  summary?: true | AIWebSummaryOptions
  subpages?: number
  freshWithinHours?: number
}

/** Options for answering a question from the web. */
export interface AIAskWebOptions {
  schema?: JSONSchemaObject
  country?: string
}

/** A page that was found or read. */
export interface AIWebPage {
  url: string
  title?: string
  publishedAt?: string
  author?: string
  excerpts?: string[]
  text?: string
  summary?: string | Record<string, unknown>
}

/** A page that was read or could not be read. */
export type AIParsedWebPage = (AIWebPage & { ok: true }) | {
  url: string
  ok: false
  failure: 'not_found' | 'blocked' | 'timeout' | 'unreachable'
}

/** A page used to answer a structured field. */
export interface AIWebSource {
  url: string
  title?: string
  publishedAt?: string
}

/** The pages and confidence reported for one structured field. */
export interface AIWebFieldSource {
  field: string
  sources: AIWebSource[]
  confidence?: string
}

/** The pages found, with any structured values requested by a schema. */
export interface AISearchWebResult {
  pages: AIWebPage[]
  data?: Record<string, unknown>
  fieldSources?: AIWebFieldSource[]
}

/** The pages read from the requested addresses. */
export interface AIParseWebResult {
  pages: AIParsedWebPage[]
}

/** The answer and the pages it came from. */
export interface AIAskWebResult {
  answer?: string
  data?: Record<string, unknown>
  sources: AIWebSource[]
}

/**
 * How one file an AI operation carried reached the model. Page numbers are
 * the original document's, whatever range was cut from it.
 */
export interface AIFileDelivery {
  /** How the file travelled: as the document itself, as its text, or as an image. */
  deliveredAs: 'document' | 'image' | 'text'

  /**
   * Present only when text was asked for and the document was sent instead:
   * the pages whose images could not be read, and why.
   */
  fallback?: {
    /** What went wrong, page by page, in the platform's words. */
    message: string

    /** The pages that could not be transcribed. */
    pages: number[]

    /** Why the document travelled instead of its text. */
    reason: 'transcription_failed'
  }

  /** The file's name. */
  filename: string

  /** The first page of the range the file was cut to, when one was named. */
  firstPage?: number

  /** The last page of the range the file was cut to, when one was named. */
  lastPage?: number

  /** The pages whose text was read from their images rather than their text layer. */
  transcribedPages: number[]
}

/**
 * The response structure from a successful AI `extract` or `summarize` operation.
 */
export interface AIExecutionResult {
  /**
   * The primary data returned by the AI. For `extract`, this is the structured
   * object matching the requested schema. For `summarize`, it's the summary string.
   */
  data: any

  /**
   * Rich metadata about the AI execution, useful for auditing, debugging, and
   * providing context to the user.
   */
  metadata: {
    /**
     * How each file the operation carried reached the model, in input order.
     * Absent when the operation carried no file, and on an answer kept from
     * before the platform reported it.
     */
    delivery?: AIFileDelivery[]

    /** The number of tokens in the input prompt. */
    inputTokens: number

    /** The number of tokens in the generated output. */
    outputTokens: number

    /** A summary of the AI's internal reasoning process, if provided. */
    reasoning?: string

    /** The number of tokens used for internal "thinking", if applicable. */
    reasoningTokens?: number
  }
}

// ============================================================================
// Internal Implementation
// ============================================================================

/**
 * Recursively processes an object to detect and upload pending files.
 * When a pending DocumentHandle is detected (has `pending: true` and `file_hash`),
 * it calls the ephemeral upload host function and hands the operation the
 * stored handle the upload answered with, carrying over the keys the caller
 * put on the handle.
 *
 * @internal
 */
async function _uploadPendingFiles(obj: any, context: Context): Promise<any> {
  if (obj === null || typeof obj !== 'object') {
    return obj
  }

  if (obj.pending === true && obj.file_hash) {
    const response = await hostExecute('action:documents/upload-ephemeral', obj, context)

    if (!response.ok) {
      throw new Error(response.error?.message || 'Failed to upload pending file')
    }

    // The upload answers with the stored file's own reference: where it is,
    // what it hashes to, its name, its type and its size. Every one of those
    // keys describes the file, so every one of them is taken from the upload
    // and none is carried over — a value from before the upload would name a
    // file that is no longer the one being read.
    //
    // Everything else on the handle is the caller's: how the file is to be
    // sent, which of its pages, and any key added to a file reference later.
    // Those describe the request, not the file, and the upload knows nothing
    // about them, so they are carried over. A caller reads a pending file and
    // a stored one the same way.
    //
    // `pending` is the one key that is neither: it said the bytes had not been
    // stored yet. They have been now, so it is dropped. A handle that still
    // called itself pending would be uploaded a second time on the next pass.
    const { pending: _pending, ...caller } = obj

    return { ...caller, ...response.data }
  }

  if (Array.isArray(obj)) {
    return Promise.all(obj.map(item => _uploadPendingFiles(item, context)))
  }

  return obj
}

/**
 * The internal, shared logic for executing any AI operation. This function
 * is not exported and serves as the single, DRY implementation for all
 * public-facing AI functions.
 *
 * @internal
 */
async function _executeAIOperation(
  operation: 'extract' | 'summarize' | 'transcribe',
  input: AIDocumentInput | DocumentHandle | object | string,
  options: AIExtractOptions | AISummarizeOptions | AITranscribePagesOptions,
  context: Context,
): Promise<AIExecutionResult> {
  const {
    model,
    prompt,
    reasoning = true,
    regenerate = false,
    systemPrompt,
    timeout,
    transcription,
  } = options as Partial<AIExtractOptions>

  if (transcription !== undefined && transcription !== 'standard' && transcription !== 'precise') {
    throw new Error('The `transcription` option must be "standard" or "precise".')
  }

  const processedInput = await _uploadPendingFiles(input, context)

  // 1. Construct the universal options payload for caching and execution.
  const universalOptions = {
    ...(transcription !== undefined && { transcription }),
    ...({ reasoning }),
  }

  // 2. Construct the full payload for the `ai-orchestrator` Go primitive.
  //    This includes the operation-specific `schema` if it exists.
  const payload = {
    input: processedInput,
    model,
    operation,
    options: universalOptions,
    prompt,
    regenerate,
    schema: (options as AIExtractOptions).schema, // Will be undefined for summarize, which is correct
    systemPrompt,
    timeout,
  }

  // 3. Call the trusted primitive. The SDK's `hostExecute` handles the complexity
  //    of the underlying `logic:` call and the async execution.
  const response = await hostExecute('logic:dev.simple.system/ai-orchestrator', payload, context)

  if (!response.ok) {
    throw new Error(response.error?.message || `AI '${operation}' operation failed.`)
  }

  // 4. Transform the raw backend response into the clean, developer-facing API contract.
  const aioData = response.data as any
  const data = aioData?.data
  const metadata = aioData?.metadata || {}

  return {
    data,
    metadata: {
      ...(Array.isArray(metadata.delivery) && { delivery: metadata.delivery.map(_fileDelivery) }),
      inputTokens: metadata.input_tokens,
      outputTokens: metadata.output_tokens,
      reasoning: metadata.reasoning,
      reasoningTokens: metadata.reasoning_tokens,
    },
  }
}

/**
 * One file's delivery as the platform reports it, in the SDK's own casing.
 * A key the platform sends as `null` is left out rather than carried as one.
 *
 * @internal
 */
function _fileDelivery(file: any): AIFileDelivery {
  return {
    deliveredAs: file.delivered_as,
    ...(file.fallback && { fallback: file.fallback }),
    filename: file.filename,
    ...(typeof file.first_page === 'number' && { firstPage: file.first_page }),
    ...(typeof file.last_page === 'number' && { lastPage: file.last_page }),
    transcribedPages: Array.isArray(file.transcribed_pages) ? file.transcribed_pages : [],
  }
}

/**
 * One page's transcription as the platform reports it: its text or its error,
 * never both. An error wins, so no partial text is handed on, and a page that
 * carries no text is reported as unread rather than as text that is not there.
 *
 * @internal
 */
function _pageTranscription(page: any): AIPageTranscription {
  if (typeof page.text === 'string' && typeof page.error !== 'string') {
    return { page: page.page, text: page.text }
  }

  return {
    error: typeof page.error === 'string' ? page.error : 'no transcription was returned for this page',
    page: page.page,
  }
}

// ============================================================================
// Public SDK Functions
// ============================================================================

/**
 * Extracts structured data from a given input using the Simple AI engine.
 *
 * @param input The source data for the extraction (string, document handle, or object).
 *   A document handle may carry `deliver_as`, `first_page` and `last_page`; see
 *   `AIDocumentInput`.
 * @param options The configuration for the extraction operation.
 * @param context The execution context provided by the host.
 * @returns A promise that resolves to an `AIExecutionResult` object.
 * @throws Will throw an error if the operation fails or inputs are invalid.
 */
export async function extract(
  input: AIDocumentInput | DocumentHandle | object | string,
  options: AIExtractOptions,
  context: Context,
): Promise<AIExecutionResult> {
  // Perform client-side validation specific to the `extract` operation.
  if (!input) {
    throw new Error('The `input` parameter is required for `extract`.')
  }

  if (!options.schema || typeof options.schema !== 'object') {
    throw new Error('The `schema` parameter must be a valid JSONSchema object for `extract`.')
  }

  if (!options.prompt || typeof options.prompt !== 'string') {
    throw new Error('The `prompt` parameter must be a non-empty string for `extract`.')
  }

  // Delegate to the shared internal execution logic.
  return _executeAIOperation('extract', input, options, context)
}

/**
 * Generates a summary for a given input using the Simple AI engine.
 *
 * @param input The source data for the summarization (string, document handle, or object).
 *   A document handle may carry `deliver_as`, `first_page` and `last_page`; see
 *   `AIDocumentInput`.
 * @param options The configuration for the summarization operation.
 * @param context The execution context provided by the host.
 * @returns A promise that resolves to an `AIExecutionResult` object containing the summary.
 * @throws Will throw an error if the operation fails or inputs are invalid.
 */
export async function summarize(
  input: AIDocumentInput | DocumentHandle | object | string,
  options: AISummarizeOptions,
  context: Context,
): Promise<AIExecutionResult> {
  // Perform client-side validation specific to the `summarize` operation.
  if (!input) {
    throw new Error('The `input` parameter is required for `summarize`.')
  }

  if (!options.prompt || typeof options.prompt !== 'string') {
    throw new Error('The `prompt` parameter must be a non-empty string for `summarize`.')
  }

  // Delegate to the shared internal execution logic.
  return _executeAIOperation('summarize', input, options, context)
}

/**
 * Withdrawn: audio and video files are not transcribed. To read the pages of
 * a PDF from their images, use `transcribePages`.
 *
 * Kept so that existing callers still build.
 *
 * @deprecated Use `transcribePages` for the pages of a PDF.
 */
export async function transcribe(
  input: DocumentHandle,
  options: AITranscribeOptions,
  context: Context,
): Promise<AIExecutionResult> {
  // Validation
  if (!input || typeof input !== 'object' || !input.file_hash) {
    throw new Error('The `input` parameter must be a valid DocumentHandle for `transcribe`.')
  }

  const {
    includeTimestamps = false,
    includeTranscript = false,
    participants,
    summarize = false,
  } = options

  if (!includeTranscript && !summarize) {
    throw new Error('At least one of `includeTranscript` or `summarize` must be true for `transcribe`.')
  }

  // Validate mime type is audio or video
  const mimeType = input.mime_type?.toLowerCase() || ''
  if (!mimeType.startsWith('audio/') && !mimeType.startsWith('video/')) {
    throw new Error('The input file must be an audio or video file for `transcribe`.')
  }

  // Build the dynamic schema based on user options
  const schemaProperties: Record<string, JSONSchema> = {
    language: {
      description: 'The detected language of the audio (ISO 639-1 code, e.g., "en", "es")',
      type: 'string',
    },
  }

  const requiredFields = ['language']

  if (includeTranscript) {
    let transcriptDesc = 'The full transcript of the audio'

    if (participants) {
      if (includeTimestamps) {
        transcriptDesc = 'The full transcript with participant labels and timestamps. Format: [MM:SS] Participant Name: text'
      }
      else {
        transcriptDesc = 'The full transcript with participant labels. Format: Participant Name: text'
      }
    }
    else if (includeTimestamps) {
      transcriptDesc = 'The full transcript with timestamps. Format: [MM:SS] text'
    }

    schemaProperties.transcript = {
      description: transcriptDesc,
      type: 'string',
    }

    requiredFields.push('transcript')
  }

  if (summarize) {
    schemaProperties.summary = {
      description: participants
        ? 'A concise summary of the audio content, including key points from each participant'
        : 'A concise summary of the audio content',
      type: 'string',
    }

    requiredFields.push('summary')
  }

  // Add participants array to schema if participant identification is requested
  if (participants) {
    schemaProperties.participants = {
      description: 'List of identified participants in the audio',
      items: { type: 'string' },
      type: 'array',
    }

    requiredFields.push('participants')
  }

  const schema: JSONSchema = {
    properties: schemaProperties,
    required: requiredFields,
    type: 'object',
  }

  // Build the prompt
  let prompt = 'Analyze this audio/video file and provide:\n'

  if (includeTranscript) {
    if (participants) {
      if (Array.isArray(participants)) {
        prompt += `- A complete transcript identifying these participants: ${participants.join(', ')}. `
      }
      else {
        prompt += '- A complete transcript with participant identification (label participants as Participant 1, Participant 2, etc.). '
      }

      if (includeTimestamps) {
        prompt += 'Include timestamps in [MM:SS] format before each participant segment.\n'
      }
      else {
        prompt += 'Format each line as "Participant Name: text".\n'
      }
    }
    else {
      prompt += includeTimestamps
        ? '- A complete transcript with timestamps in [MM:SS] format before each segment\n'
        : '- A complete transcript of all spoken content\n'
    }
  }

  if (summarize) {
    prompt += participants
      ? '- A concise summary highlighting key points from each participant\n'
      : '- A concise summary of the main points and key information\n'
  }

  if (participants) {
    if (Array.isArray(participants)) {
      prompt += `- Identify and distinguish between these participants: ${participants.join(', ')}\n`
    }
    else {
      prompt += '- Identify and list all distinct participants in the audio\n'
    }
  }

  prompt += '- The detected language code (ISO 639-1 format)\n'

  // Delegate to extract with our generated schema
  return extract(
    input,
    {
      ...options,
      prompt,
      schema,
    },
    context,
  )
}

/**
 * Transcribes the pages of a PDF that have no usable text of their own — scans,
 * image-only exhibits, text that reads as noise — from their images.
 *
 * Every such page is read once, and it is the same transcription an `extract`
 * or `summarize` that asked for text is given in the page's place, so the text
 * a caller holds for an image page is exactly the text the answer was built on.
 * Pages the platform reads as text are neither read nor returned.
 *
 * A page is not transcribed a second time to check the first: that would be
 * the same model reading the same image again, doubling the cost of every
 * scanned page without being independent of the first read. An independent
 * check reads the pages a second way — as the document itself
 * (`deliver_as: 'document'`) — and compares the answers.
 *
 * Transcriptions are kept per version of the file and page, and shared with
 * every other AI operation: a page already read for an `extract` or
 * `summarize` that asked for text is not read again.
 *
 * @param document The PDF, as a DocumentHandle. Add `first_page` and
 *   `last_page` to transcribe only those pages; they are counted from 1 and
 *   the answer numbers pages in the original document.
 * @param options Optional `regenerate` and `timeout`.
 * @param context The execution context provided by the host.
 * @returns A promise that resolves to each page's transcription, or why it has none.
 * @throws Will throw an error if the operation fails or the input is not a PDF.
 *
 * @example
 * const { data } = await transcribePages(
 *   { ...contract, first_page: 40, last_page: 52 },
 *   {},
 *   context,
 * )
 *
 * const pages = new Map<number, string>()
 * for (const page of data.pages) {
 *   if ('error' in page)
 *     continue
 *   pages.set(page.page, page.text) // the text the answer was built on
 * }
 */
export async function transcribePages(
  document: AITranscribePagesInput,
  options: AITranscribePagesOptions,
  context: Context,
): Promise<AITranscriptionResult> {
  if (!document || typeof document !== 'object' || !document.file_hash) {
    throw new Error('The `document` parameter must be a valid DocumentHandle for `transcribePages`.')
  }

  const mimeType = (document.mime_type || '').split(';')[0].trim().toLowerCase()

  if (mimeType !== 'application/pdf') {
    throw new Error('`transcribePages` reads the pages of a PDF.')
  }

  const result = await _executeAIOperation('transcribe', document, options, context)

  return {
    data: { pages: Array.isArray(result.data?.pages) ? result.data.pages.map(_pageTranscription) : [] },
    metadata: result.metadata,
  }
}

// ============================================================================
// Face Recognition API
// ============================================================================

/**
 * Enrolls a face for a subject. The face is associated with the given `subjectId`
 * within the tenant's secure collection.
 *
 * @param subjectId A unique identifier for the subject (e.g., employee ID, user ID).
 * @param image The image containing the face to enroll. Can be a base64 string or a DocumentHandle.
 * @param context The execution context provided by the host.
 * @returns A promise that resolves to an object containing the enrolled `face_id`.
 * @throws Will throw an error if the operation fails or inputs are invalid.
 */
export async function enrollFace(
  subjectId: string,
  image: DocumentHandle | string,
  context: Context,
): Promise<{ face_id: string }> {
  if (!subjectId) {
    throw new Error('The `subjectId` parameter is required for `enrollFace`.')
  }

  if (!image) {
    throw new Error('The `image` parameter is required for `enrollFace`.')
  }

  // Upload pending DocumentHandles to ephemeral storage
  const processedImage = await _uploadPendingFiles(image, context)

  const payload = {
    image: processedImage,
    subject_id: subjectId,
  }

  const response = await hostExecute('action:ai/face/enroll', payload, context)
  if (!response.ok) {
    throw new Error(response.error?.message || 'Face enrollment failed.')
  }

  return response.data
}

/**
 * Searches for faces matching the provided image within the tenant's collection.
 *
 * @param image The image to search for. Can be a base64 string or a DocumentHandle.
 * @param options Configuration for the search operation (e.g., maxFaces, similarityThreshold).
 * @param context The execution context provided by the host.
 * @returns A promise that resolves to a list of matching faces and their confidence scores.
 * @throws Will throw an error if the operation fails or inputs are invalid.
 */
export async function searchFace(
  image: DocumentHandle | string,
  options: AIFaceSearchOptions = {},
  context: Context,
): Promise<any> {
  if (!image) {
    throw new Error('The `image` parameter is required for `searchFace`.')
  }

  const processedImage = await _uploadPendingFiles(image, context)

  // Map JS property names to Elixir convention if needed, though they are passed as options
  // and parsed correctly in simple_logic if expected.
  // The simple_ai FaceEngine expects snake_case for options like max_faces or similarity_threshold.
  const mappedOptions: Record<string, any> = {}
  if (options.maxFaces !== undefined)
    mappedOptions.max_faces = options.maxFaces
  if (options.similarityThreshold !== undefined)
    mappedOptions.similarity_threshold = options.similarityThreshold

  const payload = {
    image: processedImage,
    options: mappedOptions,
  }

  const response = await hostExecute('action:ai/face/search', payload, context)
  if (!response.ok) {
    throw new Error(response.error?.message || 'Face search failed.')
  }

  return response.data
}

/**
 * Finds pages on the web that match a query.
 *
 * @example
 * const result = await searchWeb('public transit plans', { limit: 5 }, request.context)
 * console.log(result.pages[0]?.url)
 */
export async function searchWeb(
  query: string,
  options: AISearchWebOptions = {},
  context: Context,
): Promise<AISearchWebResult> {
  const payload = {
    options: Object.fromEntries(Object.entries(options).filter(([, value]) => value !== undefined)),
    query,
  }

  const response = await hostExecute('action:ai/web/search', payload, context)
  if (!response.ok) {
    throw new Error(response.error?.message || 'Web search failed.')
  }

  return response.data
}

/**
 * Reads pages from their addresses.
 *
 * @example
 * const result = await parseWeb(['https://example.com'], { fullText: true }, request.context)
 * console.log(result.pages[0]?.title)
 */
export async function parseWeb(
  urls: string[],
  options: AIParseWebOptions = {},
  context: Context,
): Promise<AIParseWebResult> {
  const payload = {
    options: Object.fromEntries(Object.entries(options).filter(([, value]) => value !== undefined)),
    urls,
  }

  const response = await hostExecute('action:ai/web/parse', payload, context)
  if (!response.ok) {
    throw new Error(response.error?.message || 'Web page reading failed.')
  }

  return response.data
}

/**
 * Answers a question from the web and returns its sources.
 *
 * @example
 * const result = await askWeb('When was the first public library founded?', {}, request.context)
 * console.log(result.answer, result.sources[0]?.url)
 */
export async function askWeb(
  question: string,
  options: AIAskWebOptions = {},
  context: Context,
): Promise<AIAskWebResult> {
  const payload = {
    options: Object.fromEntries(Object.entries(options).filter(([, value]) => value !== undefined)),
    question,
  }

  const response = await hostExecute('action:ai/web/ask', payload, context)
  if (!response.ok) {
    throw new Error(response.error?.message || 'Web answer failed.')
  }

  return response.data
}

/**
 * Deletes one or more faces from the tenant's collection by their face IDs.
 *
 * @param faceIds An array of face IDs to delete.
 * @param context The execution context provided by the host.
 * @returns A promise that resolves to an object indicating the IDs of successfully deleted faces.
 * @throws Will throw an error if the operation fails.
 */
export async function deleteFace(faceIds: string[], context: Context): Promise<{ deleted: string[] }> {
  if (!faceIds || !Array.isArray(faceIds) || faceIds.length === 0) {
    throw new Error('The `faceIds` parameter must be a non-empty array for `deleteFace`.')
  }

  const payload = {
    face_ids: faceIds,
  }

  const response = await hostExecute('action:ai/face/delete', payload, context)
  if (!response.ok) {
    throw new Error(response.error?.message || 'Face deletion failed.')
  }

  // Ensure consistent return format
  return { deleted: Array.isArray(response.data) ? response.data : response.data?.deleted || [] }
}
