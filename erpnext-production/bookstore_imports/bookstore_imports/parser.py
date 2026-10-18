"""Pure parser for the Celesa search export. Never evaluates spreadsheet formulas."""
import csv
import io
import re
import hashlib
from datetime import datetime
from decimal import Decimal, InvalidOperation

HEADERS = ['EAN','DESCRIPCION','AUTOR','EDITORIAL','PRECIO NETO','PRECIO S/IVA','COLECCION','MATERIA','IDIOMA','FECHA_EDICION','REFERENCIA_EDI','PAGINAS','ENCUADERNACION']
MAX_BYTES = 10 * 1024 * 1024
MAX_ROWS = 20000

def money(value):
    value=value.strip()
    if not re.fullmatch(r'(?:\d+|\d{1,3}(?:\.\d{3})+),\d{1,2}|\d+(?:\.\d{1,2})?', value):
        raise ValueError('Precio no reconocido: '+value[:40])
    if ',' in value: value=value.replace('.','').replace(',','.')
    try: result=Decimal(value)
    except InvalidOperation: raise ValueError('Precio no válido')
    if not result.is_finite() or result<=0 or result>1000000: raise ValueError('Precio fuera de rango')
    return str(result.quantize(Decimal('.01')))

def valid_isbn(value):
    return bool(re.fullmatch(r'97[89]\d{10}',value)) and sum(int(n)*(1 if i%2==0 else 3) for i,n in enumerate(value))%10==0

def parse(data):
    if len(data)>MAX_BYTES: raise ValueError('Máximo 10 MB por archivo')
    try: text=data.decode('utf-8-sig');encoding='utf-8'
    except UnicodeDecodeError: text=data.decode('cp1252');encoding='cp1252'
    if '\x00' in text: raise ValueError('El archivo no es un CSV de texto')
    reader=csv.reader(io.StringIO(text,newline=''),delimiter=';',strict=True)
    try: header=next(reader)
    except StopIteration: raise ValueError('Archivo vacío')
    header=[x.strip() for x in header]
    if header and header[-1]=='':header.pop()
    if header!=HEADERS:raise ValueError('Columnas inesperadas. Utiliza la exportación de búsqueda de artículos de Celesa sin cambiar sus encabezados.')
    rows=[];issues=[];seen={};duplicate_isbns=set()
    for raw in reader:
        line=reader.line_num
        if not any(x.strip() for x in raw):continue
        if len(rows)+len(issues)>=MAX_ROWS:raise ValueError('Máximo 20.000 filas')
        if len(raw)==len(HEADERS)+1 and not raw[-1].strip():raw.pop()
        if len(raw)!=len(HEADERS):issues.append({'line':line,'error':'Número de columnas incorrecto'});continue
        source={k:v.strip() for k,v in zip(HEADERS,raw)}
        isbn=re.sub(r'[\s-]','',source['EAN'])
        try:
            if not valid_isbn(isbn):raise ValueError('ISBN-13 no válido')
            if isbn in seen:
                duplicate_isbns.add(isbn);raise ValueError('ISBN repetido; revisa todas sus filas')
            seen[isbn]=line
            if not source['DESCRIPCION']:raise ValueError('Falta el título')
            if len(source['DESCRIPCION'])>140:raise ValueError('Título supera 140 caracteres')
            net=money(source['PRECIO NETO']);retail=money(source['PRECIO S/IVA'])
            warnings=[];date=None;pages=None
            if source['FECHA_EDICION']:
                try:date=datetime.strptime(source['FECHA_EDICION'],'%d-%m-%Y').date().isoformat()
                except ValueError:warnings.append('Fecha de edición no válida; se conserva el texto original')
            if source['PAGINAS']:
                if source['PAGINAS'].isdigit():pages=int(source['PAGINAS'])
                else:warnings.append('Páginas no numéricas; se conserva el texto original')
            if Decimal(net)>Decimal(retail):warnings.append('Precio neto superior al precio sin IVA')
            rows.append({'line':line,'isbn':isbn,'title':source['DESCRIPCION'],'net_eur':net,'retail_ex_vat_eur':retail,'reference':source['REFERENCIA_EDI'],'publication_date':date,'pages':pages,'source':source,'warnings':warnings})
        except ValueError as exc:issues.append({'line':line,'isbn':isbn,'error':str(exc)})
    if duplicate_isbns:
        for r in rows:
            if r['isbn'] in duplicate_isbns:issues.append({'line':r['line'],'isbn':r['isbn'],'error':'ISBN repetido; revisa todas sus filas'})
        rows=[r for r in rows if r['isbn'] not in duplicate_isbns]
    if not rows and not issues:raise ValueError('El archivo no contiene libros')
    return {'sha256':hashlib.sha256(data).hexdigest(),'encoding':encoding,'valid_count':len(rows),'error_count':len(issues),'rows':rows,'issues':issues,'warnings':['Moneda EUR para Celesa. El archivo no declara moneda.','No contiene disponibilidad, existencias, plazo de entrega ni costos de importación.','PRECIO S/IVA se conserva separado del precio de compra; no se publica como precio final.']}
