"use client"
import { useEffect, useRef, useState } from "react"
export function recordSearch(q: string) {
  if(q.trim().length<3) return
  void fetch("/api/frequent-searches",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({q}),keepalive:true}).catch(()=>{})
}
export default function FrequentSearches({onSearch}:{onSearch:(term:string)=>void}) {
  const ref=useRef<HTMLDivElement>(null)
  const [data,setData]=useState<{terms:string[];source:string}|null>(null)
  useEffect(()=>{
    const controller=new AbortController()
    const observer=new IntersectionObserver(entries=>{
      if(!entries.some(e=>e.isIntersecting)) return
      observer.disconnect()
      fetch("/api/frequent-searches",{signal:controller.signal}).then(r=>r.ok?r.json():null).then(setData).catch(()=>{})
    },{rootMargin:"200px"})
    if(ref.current) observer.observe(ref.current)
    return ()=>{observer.disconnect();controller.abort()}
  },[])
  return <div ref={ref} className="footer-find__chips">
    <span className="footer-find__chips-label">Búsquedas frecuentes</span>
    {data?.source==="suggested" && !!data.terms.length && <span className="footer-find__chips-label">Sugerencias del catálogo</span>}
    {data?.terms.map(term=><button key={term} type="button" onClick={()=>onSearch(term)}>{term}</button>)}
  </div>
}
