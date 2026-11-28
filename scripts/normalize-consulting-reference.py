"""Normalize PDF object generations for interoperable browser/PDF exports."""
import sys
from pypdf import PdfReader, PdfWriter
from pypdf.generic import NameObject

source, destination, kind = sys.argv[1:]
reader = PdfReader(source)
writer = PdfWriter()
writer.clone_document_from_reader(reader)
fields = writer.get_fields() or {}
if kind == 'pyramid':
    if len(reader.pages) != 3 or len(fields) != 67:
        raise ValueError('Expected the three-page form with 67 canonical fields.')
    values = {name: '' for name, field in fields.items() if field.get('/V')}
    if values:
        writer.update_page_form_field_values(None, values, auto_regenerate=False)
    for field in fields.values():
        field.pop(NameObject('/DV'), None)
elif kind != 'strategy' or len(reader.pages) != 1 or fields:
    raise ValueError('Unexpected reference PDF.')
with open(destination, 'wb') as stream:
    writer.write(stream)
check = PdfReader(destination, strict=True)
if len(check.pages) != len(reader.pages):
    raise ValueError('Page count changed during normalization.')
if kind == 'pyramid':
    result = check.get_fields() or {}
    if len(result) != 67 or any(field.get('/V') for field in result.values()):
        raise ValueError('Form defaults are not empty.')
