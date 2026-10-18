import {NextRequest,NextResponse} from 'next/server'
import {sdk} from '@lib/config'
export async function GET() {
 if(process.env.SANDBOX_LOGIN_ENABLED !== 'true') return new NextResponse('Not found',{status:404})
 return new NextResponse('<!doctype html><html lang="es"><meta charset="utf-8"><title>Prueba de Mercado Pago</title><body><h1>Entorno de pruebas de Mercado Pago</h1><p>Accede con tu cuenta de prueba para elegir libros y realizar una compra.</p><form method="post"><label>Correo <input name="email" type="email" required></label><br><label>Contraseña <input name="password" type="password" required autocomplete="off"></label><br><label>Sesión de pago (opcional) <input name="session"></label><br><button>Iniciar sesión</button></form></body></html>',{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}})
}
export async function POST(req:NextRequest) {
 if(process.env.SANDBOX_LOGIN_ENABLED !== 'true') return new NextResponse('Not found',{status:404})
 if(req.headers.get('origin') !== process.env.NEXT_PUBLIC_BASE_URL) return new NextResponse('Forbidden',{status:403})
 try {
 const form=await req.formData();const session=String(form.get('session')||'')
 if(session && !/^payses_[a-zA-Z0-9]+$/.test(session)) throw Error('Invalid session')
 const token=await sdk.auth.login('customer','emailpass',{email:String(form.get('email')||''),password:String(form.get('password')||'')})
 if(typeof token!=='string') throw Error('Invalid login')
 await sdk.client.fetch('/store/customers/me',{headers:{authorization:`Bearer ${token}`},cache:'no-store'})
 const result=session ? await sdk.client.fetch<{cart_id:string}>(`/store/mercadopago/sessions/${session}`,{headers:{authorization:`Bearer ${token}`},cache:'no-store'}) : null
 const response=NextResponse.redirect(new URL(session ? `/co/checkout/mercadopago?session_id=${session}` : '/account',process.env.NEXT_PUBLIC_BASE_URL),303)
 response.cookies.set('_medusa_jwt',token,{httpOnly:true,secure:true,sameSite:'lax',path:'/',maxAge:7200})
 if(result) response.cookies.set('_medusa_cart_id',result.cart_id,{httpOnly:true,secure:true,sameSite:'lax',path:'/',maxAge:7200})
 return response
 }catch{return new NextResponse('No se pudo iniciar la prueba.',{status:403})}
}
