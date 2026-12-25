"""Gera public/fonts/material-symbols-outlined.woff2 só com os ícones usados.

Uso: python scripts/icones.py   (requer: pip install fonttools brotli)
Lê public/fonts/icones.txt (gerado por scripts/icones.mjs).
1) fixa os eixos da fonte variável (FILL 0, GRAD 0, opsz 24, wght 400);
2) mantém só os glifos dos ícones + letras, sem expandir as ligaduras.
"""
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer
from fontTools import subset

ORIGEM = 'node_modules/material-symbols/material-symbols-outlined.woff2'
DESTINO = 'public/fonts/material-symbols-outlined.woff2'

nomes = [l.strip() for l in open('public/fonts/icones.txt') if l.strip()]
fonte = TTFont(ORIGEM)
existentes = set(fonte.getGlyphOrder())
ignorados = [n for n in nomes if n not in existentes]
if ignorados:
    print('Não são ícones (ignorados):', ', '.join(ignorados))
nomes = [n for n in nomes if n in existentes]
fonte = instancer.instantiateVariableFont(fonte, {'FILL': 0, 'GRAD': 0, 'opsz': 24, 'wght': 400})

opcoes = subset.Options()
opcoes.layout_features = ['*']
opcoes.layout_closure = False
opcoes.flavor = 'woff2'
opcoes.notdef_outline = True
sub = subset.Subsetter(opcoes)
letras = 'abcdefghijklmnopqrstuvwxyz0123456789_ '
sub.populate(glyphs=nomes, text=letras)
sub.subset(fonte)
fonte.flavor = 'woff2'
fonte.save(DESTINO)
print(f'{len(nomes)} ícones salvos em {DESTINO}')
