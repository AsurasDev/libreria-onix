"""Official reference sources; immutable observation with explicit unit/date validation."""
from datetime import date, datetime
from decimal import Decimal
from urllib.request import Request,urlopen
from xml.etree import ElementTree as ET
from commerce_policy import decimal,eur_cop_rate

SFC_URL='https://www.superfinanciera.gov.co/SuperfinancieraWebServiceTRM/TCRMServicesWebService/TCRMServicesWebService'
ECB_URL='https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml'


def xml_root(raw):
    if len(raw)>1_000_000 or b'<!DOCTYPE' in raw.upper() or b'<!ENTITY' in raw.upper():
        raise ValueError('XML no permitido')
    return ET.fromstring(raw)


def parse_sfc(raw,on_date):
    root=xml_root(raw)
    returns=[n for n in root.iter() if n.tag.split('}')[-1]=='return']
    if len(returns)!=1: raise ValueError('Respuesta SOAP sin resultado único')
    data={n.tag.split('}')[-1]:n.text for n in returns[0]}
    if data.get('success')!='true' or data.get('unit')!='COP': raise ValueError('SFC no certifica TRM COP válida')
    start=date.fromisoformat(data['validityFrom'][:10]); end=date.fromisoformat(data['validityTo'][:10])
    if not start<=on_date<=end: raise ValueError('TRM fuera de vigencia para la fecha solicitada')
    return {'trm':str(decimal(data['value'],positive=True)), 'sfc_id':data['id'],
            'valid_from':start.isoformat(),'valid_to':end.isoformat(),'sfc_url':SFC_URL}


def parse_ecb(raw,on_date,max_age_days=5):
    root=xml_root(raw)
    observations=[]
    for parent in root.iter():
        if parent.attrib.get('time'):
            for node in parent:
                if node.attrib.get('currency')=='USD': observations.append((parent.attrib['time'],node.attrib['rate']))
    if len(observations)!=1: raise ValueError('BCE sin referencia USD/EUR única')
    stamp,rate=observations[0]; age=(on_date-date.fromisoformat(stamp)).days
    if age<0 or age>max_age_days: raise ValueError('Referencia BCE futura o demasiado antigua')
    return {'usd_per_eur':str(decimal(rate,positive=True)),'ecb_date':stamp,'ecb_url':ECB_URL}


def fetch_rates(on_date):
    body=f'''<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:trm="http://action.trm.services.generic.action.superfinanciera.nexura.sc.com.co/"><soapenv:Body><trm:queryTCRM><tcrmQueryAssociatedDate>{on_date.isoformat()}</tcrmQueryAssociatedDate></trm:queryTCRM></soapenv:Body></soapenv:Envelope>'''.encode()
    request=Request(SFC_URL,data=body,headers={'Content-Type':'text/xml;charset=UTF-8','SOAPAction':'""'})
    with urlopen(request,timeout=25) as response: sfc=parse_sfc(response.read(1_000_001),on_date)
    with urlopen(ECB_URL,timeout=25) as response: ecb=parse_ecb(response.read(1_000_001),on_date)
    return {**sfc,**ecb,'date':on_date.isoformat(),'eur_cop':str(eur_cop_rate(sfc['trm'],ecb['usd_per_eur']))}
