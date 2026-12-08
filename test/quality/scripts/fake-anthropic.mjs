import { createServer } from 'node:http';

const proposal = {
  main: { code: 'FV', confidence: 0.95, rationale: 'La sinopsis describe una novela histórica.' },
  qualifiers: [],
};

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
  const tool = input.tools?.find(({ name }) => name === 'format_final_json_response');
  if (!tool) {
    console.log('fixture: se esperaba format_final_json_response');
    response.writeHead(400, { 'Content-Type': 'application/json' }).end(JSON.stringify({
      type: 'error', error: { type: 'invalid_request_error', message: 'Falta herramienta de salida en el fixture' },
    }));
    return;
  }
  const argumentsForTool = tool.input_schema?.properties?.output ? { output: proposal } : proposal;
  const event = {
    id: 'msg_issue_172_fixture', type: 'message', role: 'assistant', model: input.model,
    usage: { input_tokens: 25, output_tokens: 12 },
    content: [{ type: 'tool_use', id: 'tool_issue_172_fixture', name: tool.name, input: argumentsForTool }],
    stop_reason: 'tool_use', stop_sequence: null,
  };
  console.log('fixture: llama la herramienta de salida');
  if (input.stream) {
    response.writeHead(200, { 'Content-Type': 'text/event-stream' });
    function send(type, fields) {
      response.write('event: ' + type + '\ndata: ' + JSON.stringify({type, ...fields}) + '\n\n');
    }
    send('message_start', {message: {...event, content: [], stop_reason: null, usage: {input_tokens: 25, output_tokens: 0}}});
    send('content_block_start', {index: 0, content_block: {...event.content[0], input: {}}});
    send('content_block_delta', {index: 0, delta: {type: 'input_json_delta', partial_json: JSON.stringify(argumentsForTool)}});
    send('content_block_stop', {index: 0});
    send('message_delta', {delta: {stop_reason: 'tool_use', stop_sequence: null}, usage: {output_tokens: 12}});
    send('message_stop', {});
    response.end();
  } else {
    response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(event));
  }
}).listen(4010, '0.0.0.0');
