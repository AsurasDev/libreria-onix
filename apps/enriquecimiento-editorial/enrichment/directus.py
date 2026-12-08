from urllib.parse import urlparse
import os,time,uuid
import requests

class Directus:
    def __init__(self,url=None,token=None):
        self.base=(url or os.environ['DIRECTUS_URL']).rstrip('/')
        self.session=requests.Session();self.session.headers.update({'Authorization':'Bearer '+(token or os.environ['DIRECTUS_TOKEN'])})
    def call(self,path,method='GET',body=None,params=None):
        for attempt in range(3):
            try:
                response=self.session.request(method,self.base+path,json=body,params=params,timeout=(10,60))
                if response.status_code in (429,502,503,504) and attempt<2:time.sleep(2**attempt);continue
                if not response.ok:
                    codes=[e.get('extensions',{}).get('code','') for e in response.json().get('errors',[])]
                    raise RuntimeError(f'Directus {method} {path.split("?")[0]}: HTTP {response.status_code} {codes}')
                return response.json().get('data') if response.content else None
            except requests.RequestException:
                if attempt==2:raise RuntimeError('No fue posible conectar con Directus') from None
                time.sleep(2**attempt)
    def rows(self,collection,filter=None,**options):
        import json
        return self.call('/items/'+collection,params={'limit':-1,**({'filter':json.dumps(filter)} if filter else {}),**options})
    def patch(self,collection,id,body):return self.call('/items/'+collection+'/'+id,'PATCH',body)
    def ensure(self,collection,filter,body,key):
        existing=self.rows(collection,filter)
        if existing:return existing[0]
        id=str(uuid.uuid5(uuid.NAMESPACE_URL,'libreria-enrichment:'+collection+':'+key))
        try:return self.call('/items/'+collection,'POST',{'id':id,**body})
        except RuntimeError:
            existing=self.rows(collection,filter)
            if existing:return existing[0]
            raise

    def import_cover(self,url,isbn):
        # Reuse the original imported file on retries, including a lost response.
        from .media_urls import safe_url
        safe_url(url)
        title=('Seix Barral' if urlparse(url).hostname in {'proassetspdlcom.cdnstatics2.com','proassets.planetadelibros.com','www.planetadelibros.com','planetadelibros.com'} else 'Trotta' if urlparse(url).hostname in {'www.trotta.es','trotta.es'} else 'Abada' if urlparse(url).hostname in {'abadaeditores.com','www.abadaeditores.com'} else 'Impedimenta' if 'impedimenta.es' in url else 'Acantilado' if 'acantilado.es' in url else 'Periferica' if 'editorialperiferica.com' in url else 'Asteroide' if 'librosdelasteroide.com' in url else 'Anagrama')+' cover '+isbn
        import json
        params={'filter':json.dumps({'title':{'_eq':title}}),'limit':1}
        files=self.call('/files',params=params)
        if files:return files[0]
        try:file=self.call('/files/import','POST',{'url':url,'data':{'title':title}})
        except RuntimeError:
            files=self.call('/files',params=params)
            if files:return files[0]
            raise
        if not str(file.get('type','')).startswith('image/'):
            raise ValueError('La portada recibida no es una imagen')
        return file

    def import_portrait(self,url,name,source_url,credit=None):
        from .media_urls import safe_url
        import hashlib
        safe_url(url);safe_url(source_url)
        title=('Seix Barral' if urlparse(source_url).hostname in {'www.planetadelibros.com','planetadelibros.com'} else 'Trotta' if urlparse(source_url).hostname in {'www.trotta.es','trotta.es'} else 'Abada' if urlparse(source_url).hostname in {'abadaeditores.com','www.abadaeditores.com'} else 'Impedimenta' if 'impedimenta.es' in source_url else 'Acantilado' if 'acantilado.es' in source_url else 'Periferica' if 'editorialperiferica.com' in source_url else 'Asteroide' if 'librosdelasteroide.com' in source_url else 'Anagrama')+' author '+hashlib.sha256(source_url.encode()).hexdigest()[:24]
        params={'filter':__import__('json').dumps({'title':{'_eq':title}}),'limit':1}
        files=self.call('/files',params=params)
        if files:return files[0]
        description='Retrato de '+name+'\nFuente: '+source_url+('\n'+credit if credit else '')
        try:file=self.call('/files/import','POST',{'url':url,'data':{'title':title,'description':description}})
        except RuntimeError:
            files=self.call('/files',params=params)
            if files:return files[0]
            raise
        if not str(file.get('type','')).startswith('image/'):raise ValueError('El retrato recibido no es una imagen')
        return file

    def import_logo(self,url,name):
        from .media_urls import safe_url
        safe_url(url)
        title='Anagrama publisher logo' if name=='Editorial Anagrama' else name+' publisher logo'
        params={'filter':__import__('json').dumps({'title':{'_eq':title}}),'limit':1}
        files=self.call('/files',params=params)
        if files:return files[0]
        try:file=self.call('/files/import','POST',{'url':url,'data':{'title':title,'description':'Logotipo de '+name+'\nFuente: '+url}})
        except RuntimeError:
            files=self.call('/files',params=params)
            if files:return files[0]
            raise
        if not str(file.get('type','')).startswith('image/'):raise ValueError('El logotipo recibido no es una imagen')
        return file
