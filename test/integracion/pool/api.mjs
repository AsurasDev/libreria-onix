import assert from 'node:assert/strict';

export function required(name) {
  const value = process.env[name];
  assert.ok(value, `Falta ${name}; una dependencia ausente NO cuenta como prueba aprobada.`);
  return value;
}

export async function jsonRequest(base, path, { token, headers={}, method='GET', body, expected=200 }={}) {
  const response = await fetch(`${base}${path}`, {
    method, headers: { accept:'application/json', ...(token ? {authorization:`Bearer ${token}`} : {}),
      ...(body === undefined ? {} : {'content-type':'application/json'}), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body), signal:AbortSignal.timeout(30_000),
  });
  // Never put credentials or response bodies in assertion diagnostics.
  const result = await response.json();
  const kind = typeof result?.exc_type === 'string' ? result.exc_type.replace(/[^A-Za-z0-9_]/g,'') : '';
  assert.equal(response.status, expected, `${method} ${new URL(base).origin}${path.split('?')[0]} ${kind}`);
  assert.ok(result && typeof result==='object', 'La respuesta debe ser JSON');
  return result;
}

export async function clients() {
  const directusUrl=required('DIRECTUS_URL'), medusaUrl=required('MEDUSA_BASE_URL'), akeneoUrl=required('AKENEO_BASE_URL');
  const login=(base,path,options)=>eventually(()=>jsonRequest(base,path,options),result=>assert.ok(result),{timeout:180000});
  const d=await login(directusUrl,'/auth/login',{method:'POST',body:{email:required('DIRECTUS_EMAIL'),password:required('DIRECTUS_PASSWORD')}});
  const m=await login(medusaUrl,'/auth/user/emailpass',{method:'POST',body:{email:required('MEDUSA_ADMIN_EMAIL'),password:required('MEDUSA_ADMIN_PASSWORD')}});
  const a=await login(akeneoUrl,'/api/oauth/v1/token',{method:'POST',headers:{authorization:`Basic ${Buffer.from(`${required('AKENEO_CLIENT_ID')}:${required('AKENEO_CLIENT_SECRET')}`).toString('base64')}`},body:{grant_type:'password',username:required('AKENEO_USERNAME'),password:required('AKENEO_PASSWORD')}});
  assert.ok(d.data?.access_token);assert.ok(m.token);assert.ok(a.access_token);
  return {
    directus:(path,options={})=>jsonRequest(directusUrl,path,{token:d.data.access_token,...options}),
    medusa:(path,options={})=>jsonRequest(medusaUrl,path,{token:m.token,...options}),
    akeneo:(path,options={})=>jsonRequest(akeneoUrl,path,{token:a.access_token,...options}),
  };
}

export async function eventually(read, check, {timeout=180_000, interval=2000}={}) {
  const until=Date.now()+timeout;
  let last;
  do {
    try {const data=await read();check(data);return data;} catch(error) {last=error;}
    await new Promise(resolve=>setTimeout(resolve,interval));
  } while(Date.now()<until);
  throw last;
}

export const attr=(product,code)=>product.values?.[code]?.[0]?.data;
