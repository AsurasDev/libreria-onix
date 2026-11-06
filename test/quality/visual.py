"""Explicit pixel baselines: missing references fail, CI cannot approve them."""
from pathlib import Path
from PIL import Image, ImageChops


def compare(actual: Path, expected: Path, diff: Path, *, tolerance=16, max_ratio=.001):
    if not expected.exists():raise AssertionError(f'Falta referencia visual: {expected.name}. Revisar make qa-baselines; CI no la genera.')
    with Image.open(actual) as a, Image.open(expected) as e:
        a,e=a.convert('RGB'),e.convert('RGB')
        if a.size!=e.size:raise AssertionError(f'Dimensiones distintas: {a.size} != {e.size}')
        delta=ImageChops.difference(a,e)
        pixels=delta.get_flattened_data() if hasattr(delta,'get_flattened_data') else delta.getdata()
        bad=sum(max(pixel)>tolerance for pixel in pixels)
        ratio=bad/(a.width*a.height)
        if ratio>max_ratio:
            diff.parent.mkdir(parents=True,exist_ok=True)
            delta.point(lambda v:min(v*4,255)).save(diff)
            raise AssertionError(f'Regresión visual {expected.name}: {ratio:.2%} de píxeles (máximo {max_ratio:.2%}); ver {diff}')
        diff.unlink(missing_ok=True)
        return ratio
