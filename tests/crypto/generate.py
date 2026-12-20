"""Generate disposable compatibility data with the previously shipped dependency."""
import base64,hashlib,json,sys
from pathlib import Path
import cryptography
from cryptography.fernet import Fernet
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import ec
assert cryptography.__version__ == '50.0.2'
session=b'SYNTHETIC-COMPATIBILITY-SESSION-KEY'
prefixes={'smtp':b'Expense Pilot SMTP v1\0','ai':b'Expense Pilot receipt AI v1\0','totp':b'Expense Pilot TOTP v1\0','bank':b'pocketsmith-v1:'}
values={'smtp':'synthetic-mail-password','ai':'synthetic-ai-key','totp':'JBSWY3DPEHPK3PXP','bank':'synthetic-bank-key'}
data={'generated_with':cryptography.__version__,'session_key':session.decode(),'values':values}
data['tokens']={name:Fernet(base64.urlsafe_b64encode(hashlib.sha256(prefix+session).digest())).encrypt(values[name].encode()).decode() for name,prefix in prefixes.items()}
data['mail_key']=Fernet.generate_key().decode()
data['mail_value']={'access_token':'synthetic-access','refresh_token':'synthetic-refresh','expires_at':4102444800}
data['mail_token']=Fernet(data['mail_key'].encode()).encrypt(json.dumps(data['mail_value']).encode()).decode()
key=ec.generate_private_key(ec.SECP256R1())
data['apns_pem']=key.private_bytes(serialization.Encoding.PEM,serialization.PrivateFormat.PKCS8,serialization.NoEncryption()).decode()
Path(sys.argv[1]).write_text(json.dumps(data))
print('Generated synthetic compatibility fixture with cryptography 50.0.2')
