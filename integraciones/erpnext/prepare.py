"""Validate the single ERPNext application source before packaging."""
from pathlib import Path
root = Path(__file__).resolve().parent
if not (root / 'bookstore_imports').is_dir():
    raise RuntimeError('Falta bookstore_imports')
