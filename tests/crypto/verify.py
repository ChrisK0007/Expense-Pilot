"""Read old-library fixtures through application credential readers; no remote calls."""
import base64,json,os,sys,tempfile
from pathlib import Path
import cryptography
assert cryptography.__version__ == '51.0.1', cryptography.__version__
fixture=json.loads(Path(sys.argv[1]).read_text())
assert fixture['generated_with']=='50.0.2'
mode=sys.argv[2]
sys.path.insert(0,os.getcwd())
with tempfile.TemporaryDirectory() as directory:
    root=Path(directory)
    if mode=='server':
        os.environ['DATA_DIR']=directory
        (root/'session.key').write_bytes(fixture['session_key'].encode())
        import app, billing, ai_providers, security, pocketsmith
        for name,reader in [('smtp',billing.secret_box),('ai',ai_providers.box),('totp',security.box),('bank',pocketsmith.box)]:
            with app.app.app_context():
                assert reader().decrypt(fixture['tokens'][name].encode()).decode()==fixture['values'][name]
        assert (root/'session.key').read_bytes()==fixture['session_key'].encode()
        print('PASS existing SMTP, AI, TOTP and bank ciphertext; unchanged session key')
    elif mode=='relay':
        from cryptography.hazmat.primitives import hashes,serialization
        from cryptography.hazmat.primitives.asymmetric import ec
        from cryptography.hazmat.primitives.asymmetric.utils import encode_dss_signature
        import relay
        pem=root/'synthetic-apns.pem';pem.write_text(fixture['apns_pem'])
        os.environ.update(APNS_KEY_ID='SYNTHETIC',APNS_TEAM_ID='SYNTHETIC',APNS_KEY_FILE=str(pem))
        token=relay.jwt();header,claims,signature=token.split('.')
        raw=base64.urlsafe_b64decode(signature+'='*(-len(signature)%4))
        assert len(raw)==64
        key=serialization.load_pem_private_key(pem.read_bytes(),password=None)
        key.public_key().verify(encode_dss_signature(int.from_bytes(raw[:32],'big'),int.from_bytes(raw[32:],'big')),(header+'.'+claims).encode(),ec.ECDSA(hashes.SHA256()))
        assert relay.jwt()==token
        print('PASS existing PKCS8 P-256 key, ES256 relay signature and JWT cache; no APNs call')
    elif mode=='slot':
        from app.db import Store
        from app.auth import Auth
        from app.integrations import Microsoft
        (root/'mail.key').write_text(fixture['mail_key'])
        db=Store(root/'slot.sqlite')
        cfg={'data_dir':directory,'admin_user':'admin','admin_password':'synthetic-compat-password'}
        auth=Auth(db,cfg);session=auth.login('admin',cfg['admin_password'],'synthetic')
        db.set('mail_token',fixture['mail_token'])
        before=db.get('mail_token')
        mail=Microsoft(db,cfg)
        assert mail.access()==fixture['mail_value']['access_token']
        assert mail.dec(before)==fixture['mail_value']
        reopened=Store(root/'slot.sqlite')
        assert Auth(reopened,cfg).session(session)['username']=='admin'
        assert Microsoft(reopened,cfg).access()==fixture['mail_value']['access_token']
        assert reopened.get('mail_token')==before
        assert (root/'mail.key').read_text()==fixture['mail_key']
        print('PASS persisted old encrypted mailbox token, unchanged mail key and existing login session')
    else:
        raise ValueError('Unknown compatibility target')
