"""Parse untrusted receipts in a resource-bounded Linux child, never a web thread."""
import json
import subprocess
import sys
from pathlib import Path
from threading import BoundedSemaphore

_slots = BoundedSemaphore(2)


class PDFPermissionError(ValueError):
    pass


def readable_pdf(raw):
    """Called only inside the bounded PDF workers. Never rewrite the original."""
    import io
    from pypdf import PdfReader
    from pypdf.constants import UserAccessPermissions

    pdf = PdfReader(io.BytesIO(raw))
    if pdf.is_encrypted:
        if not pdf.decrypt(''):
            raise PDFPermissionError('This PDF requires an opening password. Use a copy that opens without a password.')
        permissions = pdf.user_access_permissions
        if pdf.are_permissions_valid is not True or not permissions or not permissions & UserAccessPermissions.EXTRACT:
            raise PDFPermissionError('PDF copying permission is missing or invalid. Use a copy that allows content copying.')
    return pdf


def inspect_pdf(data, extract=False):
    if not data or len(data) > 12 * 1024 * 1024:
        raise ValueError('Use a PDF no larger than 12 MB.')
    if not _slots.acquire(timeout=5):
        raise ValueError('Receipt processing is busy. Please retry shortly.')
    try:
        result = subprocess.run([sys.executable, str(Path(__file__).resolve()), 'text' if extract else 'pages'],
                                input=data, capture_output=True, timeout=15, check=True)
        value = json.loads(result.stdout)
        if 'error' in value:
            raise PDFPermissionError(value['error'])
        return value
    except PDFPermissionError:
        raise
    except (subprocess.SubprocessError, ValueError, OSError):
        raise ValueError('This PDF could not be processed safely. Use a readable PDF of 1–8 pages or upload a receipt photo.') from None
    finally:
        _slots.release()


if __name__ == '__main__':
    import resource
    resource.setrlimit(resource.RLIMIT_AS, (256 * 1024 * 1024, 256 * 1024 * 1024))
    resource.setrlimit(resource.RLIMIT_CPU, (8, 8))
    data = sys.stdin.buffer.read(12 * 1024 * 1024 + 1)
    if len(data) > 12 * 1024 * 1024: raise ValueError('size')
    try:
        pdf = readable_pdf(data)
    except PDFPermissionError as exc:
        print(json.dumps(dict(error=str(exc))))
        sys.exit(0)
    count = len(pdf.pages)
    if not 1 <= count <= 8: raise ValueError('pages')
    text = ''
    if sys.argv[1] == 'text':
        for page in pdf.pages:
            text += (page.extract_text() or '')[:24000-len(text)] + '\n'
            if len(text) >= 24000: break
    print(json.dumps(dict(pages=count, text=text[:24000])))
