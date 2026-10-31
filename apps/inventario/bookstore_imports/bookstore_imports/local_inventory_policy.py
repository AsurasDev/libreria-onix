"""Server-side invariants; no framework dependency or stock side effects."""
from contextlib import contextmanager
from contextvars import ContextVar

_action = ContextVar('local_inventory_action', default=None)
PROTECTED = ('status', 'preview_json', 'review_hash', 'valid_rows', 'error_rows', 'reconciliation', 'imported_at')
IMMUTABLE = PROTECTED + ('source_file', 'warehouse', 'company')

@contextmanager
def applying(action):
    if action not in ('review', 'apply'): raise ValueError('Acción interna inválida.')
    token = _action.set(action)
    try: yield
    finally: _action.reset(token)

def validate_transition(current, previous=None):
    previous = previous or {}
    action = _action.get()
    if previous.get('status') == 'Importado':
        if any(current.get(field) != previous.get(field) for field in IMMUTABLE):
            raise ValueError('Una carga aplicada es inmutable. Crea otra carga para corregir existencias.')
        return
    if action is None:
        if not previous:
            if current.get('status', 'Borrador') != 'Borrador' or any(current.get(f) for f in PROTECTED if f != 'status'):
                raise ValueError('La carga nueva debe estar en Borrador, sin resultados de revisión.')
        elif any(current.get(field) != previous.get(field) for field in PROTECTED):
            raise ValueError('Usa Revisar archivo o Aplicar inventario para cambiar los resultados.')
    elif action == 'review' and current.get('status') != 'Revisado':
        raise ValueError('Estado de revisión inválido.')
    elif action == 'apply' and (previous.get('status') != 'Revisado' or current.get('status') != 'Importado' or not current.get('reconciliation')):
        raise ValueError('La aplicación requiere revisión y conciliación ERP.')


def acknowledged_deliveries(total, baseline):
    from decimal import Decimal, InvalidOperation
    try:
        total, baseline = Decimal(str(total)), Decimal(str(baseline))
        if not total.is_finite() or not baseline.is_finite() or total < baseline or baseline < 0 or total != total.to_integral_value() or baseline != baseline.to_integral_value():
            raise ValueError('Entregas acumuladas locales requieren conciliación explícita.')
    except InvalidOperation:
        raise ValueError('Acumulado de entregas inválido.') from None
    return int(total - baseline)
