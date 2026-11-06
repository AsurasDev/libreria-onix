"""Pure pricing policy: PVP converted to COP plus import costs. No extra margin."""
from decimal import Decimal, ROUND_CEILING


def isbn13(value):
    value = str(value or '').replace('-', '').replace(' ', '')
    if len(value) != 13 or not value.isdigit() or not value.startswith(('978', '979')):
        raise ValueError('Se requiere ISBN-13 de libro (978/979)')
    if sum(int(n) * (1 if i % 2 == 0 else 3) for i, n in enumerate(value)) % 10:
        raise ValueError('Dígito de control ISBN incorrecto')
    return value


def decimal(value, *, positive=False):
    value=Decimal(str(value))
    if not value.is_finite() or value < 0 or (positive and value == 0):
        raise ValueError('Importe/tasa inválida')
    return value


def eur_cop_rate(trm_cop_per_usd, usd_per_eur):
    """COP/USD × USD/EUR = COP/EUR; never treat TRM as the euro rate."""
    return decimal(trm_cop_per_usd,positive=True)*decimal(usd_per_eur,positive=True)


def suggested_price(pvp, fx=1, import_cost=0, rounding=1, import_eur=0):
    pvp=decimal(pvp,positive=True); fx=decimal(fx,positive=True)
    import_cost=decimal(import_cost); import_eur=decimal(import_eur)
    rounding=decimal(rounding,positive=True)
    total=(pvp+import_eur)*fx+import_cost
    price=(total/rounding).to_integral_value(rounding=ROUND_CEILING)*rounding
    return float(total),float(price)


def projected_stock(physical, other_reservations, safety=0):
    # Medusa deducts its own reservations. Do not deduct those a second time.
    return max(0, float(physical)-float(other_reservations)-float(safety))
