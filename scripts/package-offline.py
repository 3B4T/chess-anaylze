"""Bundle the built offline app and its license notices for GitHub Releases."""

import json
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

root = Path(__file__).resolve().parents[1]
release = root / 'release'
version = json.loads((root / 'package.json').read_text(encoding='utf-8'))['version']
archive = release / f'Chess-Analyze-{version}-offline.zip'
files = {
    'Chess-Analyze.html': release / 'Chess-Analyze.html',
    'README.md': root / 'README.md',
    'licenses/stockfish-COPYING.txt': root / 'node_modules/stockfish/Copying.txt',
    'licenses/stockfish-AUTHORS.txt': root / 'node_modules/stockfish/AUTHORS',
    'licenses/chess.js-LICENSE.txt': root / 'node_modules/chess.js/LICENSE',
    'licenses/pgn-parser-LICENSE.txt': root / 'node_modules/@mliebelt/pgn-parser/LICENSE',
    'licenses/pgn-types-LICENSE.txt': root / 'node_modules/@mliebelt/pgn-types/LICENSE',
}

# Leave the last complete package intact if an input is missing.
temporary = archive.with_suffix('.zip.tmp')
try:
    with ZipFile(temporary, 'w', compression=ZIP_DEFLATED) as bundle:
        for name, source in files.items():
            bundle.write(source, arcname=name)
    temporary.replace(archive)
finally:
    temporary.unlink(missing_ok=True)
print(archive)
