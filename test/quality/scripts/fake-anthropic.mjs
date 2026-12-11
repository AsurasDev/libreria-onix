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
  if (input.model !== 'claude-sonnet-5' || input.thinking?.type !== 'disabled') {
    return invalidRequest(response, 'Se esperaba Claude Sonnet 5 con thinking.type=disabled.');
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
