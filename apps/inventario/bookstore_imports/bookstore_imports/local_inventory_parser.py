"""Strict, side-effect-free preview for local stock snapshots in COP.

Rows specify absolute quantity for that ISBN. Missing ISBNs are never removed.
This module does not create stock, approve prices, or call exchange-rate services.
"""
import csv
import hashlib
import io
import re
from decimal import Decimal, InvalidOperation

HEADERS = ('isbn', 'cantidad', 'precio_cop')
TEMPLATE = 'isbn,cantidad,precio_cop\n'

def parse_local_inventory(content):
    if not isinstance(content, bytes):
        raise ValueError('El archivo debe leerse como bytes.')
    if len(content) > 5 * 1024 * 1024:
        raise ValueError('El archivo supera 5 MB.')
    text = content.decode('utf-8-sig')
    reader = csv.DictReader(io.StringIO(text, newline=''))
    if reader.fieldnames != list(HEADERS):
        raise ValueError('Usa exactamente las columnas: isbn,cantidad,precio_cop.')
    rows, seen = [], {}
    for line, raw in enumerate(reader, 2):
        if line > 10001:
            raise ValueError('Máximo 10.000 filas por carga.')
        errors = []
        isbn = (raw.get('isbn') or '').strip()
        quantity = (raw.get('cantidad') or '').strip()
        price = (raw.get('precio_cop') or '').strip()
        if None in raw or any(value is None for value in raw.values()):
            errors.append('La fila no tiene exactamente tres columnas.')
        if len(isbn) != 13 or not isbn.startswith(('978', '979')) or not isbn.isascii() or not isbn.isdigit() or sum(int(c) * (1 if i % 2 == 0 else 3) for i, c in enumerate(isbn)) % 10:
            errors.append('ISBN-13 inválido.')
        if not quantity.isascii() or not quantity.isdigit() or len(quantity) > 9:
            errors.append('La cantidad debe ser un entero no negativo de hasta nueve dígitos.')
        try:
            if not re.fullmatch(r"[0-9]+(?:\.[0-9]{1,2})?", price):
                raise InvalidOperation
            amount = Decimal(price)
            if not amount.is_finite() or amount <= 0 or amount > Decimal('999999999999') or amount != amount.quantize(Decimal('0.01')):
                raise InvalidOperation
        except (InvalidOperation, ValueError):
            amount = None
            errors.append('Precio COP positivo, con máximo dos decimales, sin separadores de miles.')
        row = {'line': line, 'isbn': isbn, 'quantity': int(quantity) if quantity.isascii() and quantity.isdigit() and len(quantity) <= 9 else None,
               'price_cop': str(amount) if amount is not None else None, 'errors': errors}
        if isbn in seen:
            errors.append('ISBN duplicado en el archivo.')
            if 'ISBN duplicado en el archivo.' not in seen[isbn]['errors']:
                seen[isbn]['errors'].append('ISBN duplicado en el archivo.')
        else:
            seen[isbn] = row
        rows.append(row)
    if not rows:
        raise ValueError('El archivo no contiene libros.')
    return {'sha256': hashlib.sha256(content).hexdigest(), 'currency': 'COP',
            'quantity_policy': 'absolute_per_isbn_preserve_absent', 'rows': rows,
            'valid_count': sum(not row['errors'] for row in rows),
            'error_count': sum(bool(row['errors']) for row in rows)}
