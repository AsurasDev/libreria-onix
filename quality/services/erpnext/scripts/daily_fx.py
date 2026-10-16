"""Called by commerce worker daily after 12:15 America/Bogota; retry on failure."""
from datetime import datetime
from zoneinfo import ZoneInfo
import frappe
from commerce_policy import suggested_price
from fx_sources import fetch_rates


def daily_fx(force=False):
    today=datetime.now(ZoneInfo('America/Bogota')).date()
    name=today.isoformat()
    if not force and frappe.db.exists('Book Daily FX',name): return {'date':name,'already_applied':True}
    # Nothing is written until BOTH providers have succeeded and been validated.
    rates=fetch_rates(today)
    for currency,rate in [('USD',rates['trm']),('EUR',rates['eur_cop'])]:
        filters={'date':name,'from_currency':currency,'to_currency':'COP'}
        existing=frappe.db.get_value('Currency Exchange',filters,'name')
        doc=frappe.get_doc('Currency Exchange',existing) if existing else frappe.new_doc('Currency Exchange')
        doc.update({**filters,'exchange_rate':float(rate),'for_buying':1,'for_selling':1});doc.save()
    count=0
    for item in frappe.get_all('Item',filters={'custom_commerce_enabled':1,'custom_daily_import_price':1,'disabled':0},fields=['name','custom_pvp_eur','custom_import_eur','custom_import_cop']):
        _,price=suggested_price(item.custom_pvp_eur,rates['eur_cop'],item.custom_import_cop or 0,import_eur=item.custom_import_eur or 0)
        filters={'item_code':item.name,'price_list':'Ecommerce COP','currency':'COP','valid_from':name}
        existing=frappe.db.get_value('Item Price',filters,'name')
        doc=frappe.get_doc('Item Price',existing) if existing else frappe.new_doc('Item Price')
        doc.update({**filters,'price_list_rate':price,'selling':1});doc.save();count+=1
    doc=frappe.get_doc('Book Daily FX',name) if frappe.db.exists('Book Daily FX',name) else frappe.new_doc('Book Daily FX')
    doc.update({key:value for key,value in rates.items() if key!='date'})
    doc.run_date=name;doc.prices_updated=count;doc.save(ignore_permissions=True)
    frappe.db.commit()
    return {**rates,'prices_updated':count}

if __name__=='__main__':
    import os,json
    os.chdir('/home/frappe/frappe-bench/sites');frappe.init(site='frontend');frappe.connect();frappe.set_user('Administrator')
    try: print(json.dumps(daily_fx(force='--force' in __import__('sys').argv),indent=2))
    except Exception:
        frappe.db.rollback();raise
    finally: frappe.destroy()
