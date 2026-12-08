from .anagrama import safe_url as validate, HOSTS as ANAGRAMA_HOSTS
from .asteroide import HOSTS as ASTEROIDE_HOSTS
from .periferica import HOSTS as PERIFERICA_HOSTS
from .acantilado import HOSTS as ACANTILADO_HOSTS
from .impedimenta import HOSTS as IMPEDIMENTA_HOSTS
from .seix_catalogue import HOSTS as SEIX_BARRAL_HOSTS
from .trotta import HOSTS as TROTTA_HOSTS
from .abada import HOSTS as ABADA_HOSTS
def safe_url(url):return validate(url, ANAGRAMA_HOSTS | ASTEROIDE_HOSTS | PERIFERICA_HOSTS | ACANTILADO_HOSTS | IMPEDIMENTA_HOSTS | SEIX_BARRAL_HOSTS | TROTTA_HOSTS | ABADA_HOSTS)
