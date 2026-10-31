"""Supply identity and business-day scheduling, without external side effects."""
from datetime import date, timedelta
import unicodedata
from commerce_policy import isbn13

def order_identity(sku):
    sku = str(sku or '')
    if sku.startswith('literaria-local-'):
        return 'custom_commerce_isbn', isbn13(sku[len('literaria-local-'):]), True
    return ('custom_copy_sku' if sku.startswith('segundazo-') else 'custom_store_sku' if sku.startswith('filosofica-') else 'custom_commerce_isbn'), sku, False

def local_lead_days(city):
    city = ''.join(c for c in unicodedata.normalize('NFD', str(city or '')) if not unicodedata.combining(c)).strip().lower()
    return 1 if city in ('bogota', 'bogota d.c.', 'bogota dc', 'bogota d.c', 'bogota, distrito capital', 'bogota distrito capital') else 5

def business_date(start, days, holidays=()):
    current = date.fromisoformat(str(start)[:10])
    excluded = {str(day)[:10] for day in holidays}
    if not isinstance(days, int) or days < 0: raise ValueError('Plazo hábil inválido')
    while days:
        current += timedelta(days=1)
        if current.weekday() < 5 and current.isoformat() not in excluded: days -= 1
    return current.isoformat()
