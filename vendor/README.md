# Paquetes guardados en el repositorio

| Archivo | Origen | Descargado | SHA-512 |
|---|---|---|---|
| `xlsx-0.20.3.tgz` | <https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz> (SheetJS, Apache-2.0) | 2026-12-16 | el `integrity` de `pnpm-lock.yaml` |

npm se quedó en la 0.18.5, que tiene fallos de seguridad conocidos. Para comprobar el archivo, descárgalo del origen y compara:

```bash
openssl dgst -sha512 -binary vendor/xlsx-0.20.3.tgz | base64
```
