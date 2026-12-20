import { createServer } from 'node:http';

const proposal = {
  main: { code: 'FV', confidence: 0.95, rationale: 'La sinopsis describe una novela histórica.' },
  qualifiers: [],
};

const searchCall = {
  type: 'tool_use',
  id: 'toolu_thema_search_fixture',
  name: 'thema_buscar',
  input: { q: 'ficción histórica', scheme: '93' },
};
const batches = new Map();

async function batchRejection(input) {
  const user = input.messages.find(({ role }) => role === 'user');
  const marker = /THEMA_QA_BATCH:([0-9a-f]{32}):([0-9a-f-]{36})/.exec(JSON.stringify(user?.content ?? ''));
  if (!marker) return null;

  const [, caseId, bookId] = marker;
  const batch = batches.get(caseId) ?? { bookIds: [], startedTooEarly: false };
  const { bookIds } = batch;
  if (!bookIds.includes(bookId)) bookIds.push(bookId);
  batches.set(caseId, batch);

  // Check onix-sync's view of Directus before every subsequent model call.
  // The original workflow sent the full batch to Claude before any of these saves.
  if (bookId === bookIds[0]) return null;
  const context = await fetch(`http://onix-sync:3000/thema/books/${bookIds[0]}/context`, {
    headers: { Authorization: 'Bearer quality-local-sync-secret' },
    signal: AbortSignal.timeout(5000),
  });
  if (!context.ok) return 'No se pudo leer el primer libro desde onix-sync.';
  const result = await context.json();
  const saved = result.current_subjects.some(({ code, is_main, origin }) =>
    code === 'FV' && is_main && origin === 'ai'
  );
  if (!saved) batch.startedTooEarly = true;
  if (batch.startedTooEarly) return 'Claude recibió otro libro antes de guardar el primero en Directus.';
  if (bookId === bookIds[1]) return 'Fallo de Claude provocado para el segundo libro del lote.';
  return null;
}

function invalidRequest(response, message) {
  console.log('fixture: ' + message);
  response.writeHead(400, { 'Content-Type': 'application/json' }).end(JSON.stringify({
    type: 'error', error: { type: 'invalid_request_error', message },
  }));
}

function sendMessage(response, input, toolCall) {
  const message = {
    id: 'msg_' + toolCall.id,
    type: 'message',
    role: 'assistant',
    model: input.model,
    usage: { input_tokens: 25, output_tokens: 12 },
    content: [toolCall],
    stop_reason: 'tool_use',
    stop_sequence: null,
  };
  if (!input.stream) {
    response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(message));
    return;
  }

  response.writeHead(200, { 'Content-Type': 'text/event-stream' });
  function send(type, fields) {
    response.write('event: ' + type + '\ndata: ' + JSON.stringify({ type, ...fields }) + '\n\n');
  }
  send('message_start', {
    message: { ...message, content: [], stop_reason: null, usage: { input_tokens: 25, output_tokens: 0 } },
  });
  send('content_block_start', { index: 0, content_block: { ...toolCall, input: {} } });
  send('content_block_delta', {
    index: 0, delta: { type: 'input_json_delta', partial_json: JSON.stringify(toolCall.input) },
  });
  send('content_block_stop', { index: 0 });
  send('message_delta', { delta: { stop_reason: 'tool_use', stop_sequence: null }, usage: { output_tokens: 12 } });
  send('message_stop', {});
  response.end();
}

createServer(async (request, response) => {
  if (request.method === 'GET' && request.url === '/health') {
    response.writeHead(200).end();
    return;
  }
  if (request.method !== 'POST' || request.url !== '/v1/messages') {
    response.writeHead(404).end();
    return;
  }
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  const input = JSON.parse(Buffer.concat(chunks));
  if (input.model !== 'claude-haiku-5-5' || input.thinking?.type !== 'disabled') {
    return invalidRequest(response, 'Se esperaba Claude Haiku 5.5 con thinking.type=disabled.');
  }
  if (['temperature', 'top_p', 'top_k'].some((field) => Object.hasOwn(input, field))) {
    return invalidRequest(response, 'Claude Haiku 5.5 requiere omitir los parámetros de muestreo.');
  }
  if (input.tool_choice && input.tool_choice.type !== 'auto') {
    return invalidRequest(response, 'Se esperaba selección automática de herramientas.');
  }
  const outputTool = input.tools?.find(({ name }) => name === 'format_final_json_response');
  if (!outputTool || !input.tools.some(({ name }) => name === searchCall.name)) {
    return invalidRequest(response, 'Faltan las herramientas de búsqueda Thema o salida estructurada.');
  }
  const search = input.messages.find(({ role }) => role === 'assistant');
  if (!search) {
    try {
      const rejection = await batchRejection(input);
      if (rejection) return invalidRequest(response, rejection);
    } catch {
      return invalidRequest(response, 'No se pudo comprobar la persistencia del primer libro del lote.');
    }
    console.log('fixture: solicita la búsqueda Thema');
    return sendMessage(response, input, searchCall);
  }
  const toolCall = search.content.find(({ type }) => type === 'tool_use');
  if (toolCall?.id !== searchCall.id || toolCall.name !== searchCall.name) {
    return invalidRequest(response, 'No regresó la llamada a la herramienta de búsqueda.');
  }
  const result = input.messages
    .filter(({ role, content }) => role === 'user' && Array.isArray(content))
    .flatMap(({ content }) => content)
    .find(({ type, tool_use_id }) => type === 'tool_result' && tool_use_id === searchCall.id);
  if (!result || result.is_error || !JSON.stringify(result.content).includes('Ficción histórica')) {
    return invalidRequest(response, 'La búsqueda Thema no devolvió el encabezado esperado.');
  }
  console.log('fixture: confirma la búsqueda y llama la herramienta de salida');
  return sendMessage(response, input, {
    type: 'tool_use',
    id: 'toolu_thema_final_fixture',
    name: outputTool.name,
    input: outputTool.input_schema?.properties?.output ? { output: proposal } : proposal,
  });
}).listen(4010, '0.0.0.0');
