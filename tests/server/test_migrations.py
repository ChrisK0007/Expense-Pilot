"""Migration history, existing-data adoption and failure atomicity."""
import importlib
import sqlite3
import unittest
from pathlib import Path
from unittest.mock import patch
import migrations
from migrations import apply, execute_script


class MigrationTest(unittest.TestCase):
    def setUp(self):
        self.connection = sqlite3.connect(':memory:')
        self.connection.execute('PRAGMA foreign_keys=ON')
        self.addCleanup(self.connection.close)

    def test_beta13_currency_upgrade_preserves_populated_records_and_receipt_links(self):
        c=self.connection
        previous=sorted(p for p in Path(migrations.__file__).parent.glob('m[0-9][0-9][0-9]_*.py') if p.name<'m042_')
        with patch('migrations.Path.glob',return_value=previous): apply(c)
        c.execute("INSERT INTO users(id,name,email,password,role) VALUES (1,'Owner','owner@example.test','synthetic-hash','owner')")
        c.execute("INSERT INTO receipts(id,user_id,filename,mime) VALUES ('synthetic.png',1,'original.png','image/png')")
        c.execute("INSERT INTO expenses(id,user_id,date,merchant,amount_cents,scope,category,receipt_id,work_percent,business_percent) VALUES (1,1,'2026-10-08','Existing supplier',1563,'business','Other','synthetic.png',20,60)")
        c.execute("INSERT INTO login_sessions(token_hash,user_id,kind,expires) VALUES ('synthetic',1,'auth',9999999999)")
        c.commit()
        tables=['users','receipts','expenses','login_sessions']
        columns={t:[r[1] for r in c.execute('PRAGMA table_info('+t+')')] for t in tables}
        before={t:c.execute('SELECT * FROM '+t).fetchall() for t in tables}
        apply(c);apply(c)
        for t in tables:
            self.assertEqual(c.execute('SELECT '+','.join(columns[t])+' FROM '+t).fetchall(),before[t])
        self.assertEqual(c.execute('SELECT fx_json FROM expenses').fetchall(),[('',)])
        for t in ('fx_cache','fx_quotes','fx_history'):
            self.assertEqual(c.execute('SELECT count(*) FROM '+t).fetchone()[0],0)
        self.assertEqual(c.execute('PRAGMA foreign_key_check').fetchall(),[])

    def test_recovery_upgrade_and_fuel_source_preserve_old_records(self):
        c = self.connection
        previous = sorted(p for p in Path(migrations.__file__).parent.glob('m[0-9][0-9][0-9]_*.py') if p.name < 'm039_')
        with patch('migrations.Path.glob', return_value=previous):
            apply(c)
        c.execute("INSERT INTO users(id,name,email,password,role) VALUES (1,'Owner','owner@example.test','existing-hash','owner')")
        c.execute("INSERT INTO vehicles(id,user_id,name) VALUES (1,1,'Existing vehicle')")
        c.execute("INSERT INTO expenses(id,user_id,date,merchant,amount_cents,vehicle_id,scope,category) VALUES (1,1,'2026-11-01','Existing fuel',5000,1,'personal','Vehicle expenses')")
        c.execute('INSERT INTO vehicle_fuel VALUES (1,25000,1234000,1)')
        c.execute("INSERT INTO login_sessions(token_hash,user_id,kind,expires) VALUES ('synthetic',1,'auth',9999999999)")
        c.commit()
        users = c.execute('SELECT * FROM users').fetchall()
        sessions = c.execute('SELECT * FROM login_sessions').fetchall()
        apply(c); apply(c)
        self.assertEqual(c.execute('SELECT * FROM users').fetchall(), users)
        self.assertEqual(c.execute('SELECT * FROM login_sessions').fetchall(), sessions)
        self.assertEqual(c.execute('SELECT * FROM vehicle_fuel').fetchall(), [(1,25000,1234000,1,'unknown')])
        self.assertEqual(c.execute('SELECT * FROM password_resets').fetchall(), [])
        self.assertEqual(c.execute('PRAGMA foreign_key_check').fetchall(), [])

    def test_security_upgrade_preserves_accounts_and_sessions_without_claiming_email_proof(self):
        c = self.connection
        previous = sorted(p for p in Path(migrations.__file__).parent.glob('m[0-9][0-9][0-9]_*.py') if p.name < 'm038_')
        with patch('migrations.Path.glob', return_value=previous):
            apply(c)
        c.execute("INSERT INTO users(id,name,email,password,role) VALUES (1,'Owner','owner@example.test','existing-hash','owner')")
        c.execute("INSERT INTO login_sessions(token_hash,user_id,kind,expires) VALUES ('synthetic',1,'auth',9999999999)")
        c.commit()
        users = c.execute('SELECT * FROM users').fetchall()
        sessions = c.execute('SELECT * FROM login_sessions').fetchall()
        apply(c)
        self.assertEqual(c.execute('SELECT * FROM users').fetchall(), users)
        self.assertEqual(c.execute('SELECT * FROM login_sessions').fetchall(), sessions)
        self.assertEqual(c.execute('SELECT * FROM email_verification').fetchall(), [])
        self.assertEqual(c.execute('SELECT * FROM request_limits').fetchall(), [])

    def test_quote_link_upgrade_expires_converted_and_previously_converted_quotes(self):
        c = self.connection
        previous = sorted(p for p in Path(migrations.__file__).parent.glob('m[0-9][0-9][0-9]_*.py') if p.name < 'm037_')
        with patch('migrations.Path.glob', return_value=previous):
            apply(c)
        c.execute("INSERT INTO billing_clients(id,name) VALUES (1,'Test client')")
        c.executemany("""INSERT INTO billing_documents(id,kind,number,state,client_id,client,business,
            issue_date,due_date,lines,tax_mode,subtotal_cents,gst_cents,total_cents,created_at)
            VALUES (?,'quote',?,?,1,'{}','{}','2026-11-01','2026-11-15','[]','none',100,0,100,'2026-11-01')""",
            [(1, 'QUO-1', 'converted'), (2, 'QUO-2', 'accepted'), (3, 'QUO-3', 'accepted')])
        c.executemany("""INSERT INTO billing_quote_acceptance(document_id,token_hash,recipient,accepted_name,accepted_at)
            VALUES (?,?,'client@example.test','Test client','2026-11-12')""",
            [(1, 'converted-token'), (2, 'restored-token'), (3, 'current-token')])
        c.executemany('INSERT INTO audit(action,entity) VALUES (?,?)',
                      [('quote draft created', '2'), ('document convert', '2'),
                       ('document convert', '3'), ('quote draft created', '3')])
        c.commit()
        apply(c)
        self.assertEqual(c.execute('SELECT token_hash FROM billing_quote_acceptance ORDER BY document_id').fetchall(),
                         [(None,), (None,), ('current-token',)])
        self.assertEqual(c.execute('SELECT COUNT(*) FROM billing_quote_acceptance WHERE accepted_name IS NOT NULL').fetchone(), (3,))

    def test_merchant_directory_upgrade_preserves_source_names(self):
        c=self.connection
        previous=sorted(p for p in Path(migrations.__file__).parent.glob('m[0-9][0-9][0-9]_*.py') if p.name<'m032_')
        with patch('migrations.Path.glob',return_value=previous): apply(c)
        c.execute("INSERT INTO users(id,name,email,password,role) VALUES (1,'Owner','owner@test','hash','owner')")
        c.executemany('INSERT INTO expenses(user_id,date,merchant,amount_cents,scope,category,status) VALUES (1,?,?,1000,?,?,?)',
                      [('2026-11-02','COASTAL SUPPLIES','business','Other','review'),
                       ('2026-11-01','Coastal Supplies','business','Other','ready')])
        c.commit();apply(c)
        self.assertEqual(c.execute('SELECT name FROM merchants').fetchall(),[('Coastal Supplies',)])
        self.assertEqual(c.execute('SELECT merchant FROM expenses ORDER BY id').fetchall(),[('COASTAL SUPPLIES',),('Coastal Supplies',)])
        self.assertEqual(c.execute('PRAGMA foreign_key_check').fetchall(),[])

    def test_equipment_evidence_upgrade_preserves_saved_deductions(self):
        c=self.connection
        previous=sorted(p for p in Path(migrations.__file__).parent.glob('m[0-9][0-9][0-9]_*.py') if p.name<'m027_')
        with patch('migrations.Path.glob',return_value=previous): apply(c)
        c.execute("INSERT INTO users(id,name,email,password,role) VALUES (1,'Owner','owner@test','hash','owner')")
        c.execute("INSERT INTO equipment_assets(id,user_id,name,acquired,cost_cents,work_percent,business_percent,version) VALUES (7,1,'Existing asset','2023-01-01',60000,50,25,8)")
        c.execute("INSERT INTO equipment_depreciation(asset_id,year,amount_cents,notes,confirmed,work_percent,business_percent,claimable_cents) VALUES (7,2025,8000,'Accountant amount',1,50,25,8000)")
        c.commit();before=c.execute('SELECT * FROM equipment_depreciation').fetchall();apply(c)
        self.assertEqual(c.execute('SELECT cost_cents,version,evidence_receipt_id FROM equipment_assets').fetchone(),(60000,8,None))
        self.assertEqual(c.execute('SELECT * FROM equipment_depreciation').fetchall(),before)
        self.assertEqual(c.execute('PRAGMA foreign_key_check').fetchall(),[])

    def test_existing_database_adoption_preserves_values_and_retires_employee(self):
        c = self.connection
        apply(c)
        c.execute("INSERT INTO users(id,name,email,password,role,version) VALUES (1,'Owner','owner@test','hash','owner',3),(2,'Legacy','old@test','hash','employee',7)")
        c.execute("INSERT INTO receipts VALUES ('receipt',2,'kept.png','image/png')")
        c.execute("INSERT INTO expenses(user_id,date,merchant,amount_cents,scope,category,percent,work_percent,business_percent,receipt_id) VALUES (2,'2026-01-01','Kept',12345,'split','Other',50,30,20,'receipt')")
        c.execute("INSERT INTO login_sessions(token_hash,user_id,kind,expires) VALUES ('kept-session',1,'full',9999999999)")
        c.execute("INSERT INTO wfh_schedules(user_id,version,data) VALUES (1,3,'{}')")
        c.execute('DROP TABLE schema_migrations')  # 0.8.1 has no ledger.
        c.commit()
        apply(c)
        self.assertEqual(c.execute('SELECT amount_cents,work_percent,business_percent,receipt_id FROM expenses').fetchone(), (12345,30,20,'receipt'))
        self.assertEqual(c.execute('SELECT active,version FROM users WHERE id=2').fetchone(),(0,8))
        self.assertEqual(c.execute('SELECT active,version FROM users WHERE id=1').fetchone(),(1,3))
        self.assertEqual(c.execute('SELECT count(*) FROM login_sessions').fetchone()[0],1)
        ledger = c.execute('SELECT * FROM schema_migrations ORDER BY version').fetchall()
        self.assertEqual(len(ledger),45)
        self.assertEqual(c.execute('SELECT version,data FROM wfh_schedules WHERE user_id=1').fetchone(),(3,'{}'))
        apply(c)
        self.assertEqual(c.execute('SELECT * FROM schema_migrations ORDER BY version').fetchall(),ledger)
        self.assertEqual(c.execute('SELECT version FROM users WHERE id=2').fetchone()[0],8)
        self.assertEqual(c.execute('PRAGMA foreign_key_check').fetchall(),[])

    def test_failed_migration_rolls_back_schema_data_and_ledger_then_retries(self):
        module = importlib.import_module('migrations.m002_billing')
        def broken(c):
            execute_script(c, "CREATE TABLE partial(id INTEGER); INSERT INTO partial VALUES (1);")
            c.execute("INSERT INTO accounts(name,bank) VALUES ('Should roll back','Test')")
            raise RuntimeError('simulated failure')
        with patch.object(module, 'upgrade', broken):
            with self.assertRaisesRegex(RuntimeError,'simulated failure'):
                apply(self.connection)
        c = self.connection
        self.assertIsNone(c.execute("SELECT name FROM sqlite_master WHERE name='partial'").fetchone())
        self.assertEqual(c.execute('SELECT count(*) FROM accounts').fetchone()[0],0)
        self.assertEqual(c.execute('SELECT version FROM schema_migrations').fetchall(), [('m001_core',)])
        self.assertFalse(c.in_transaction)
        apply(c)
        self.assertEqual(c.execute('SELECT count(*) FROM schema_migrations').fetchone()[0],45)

    def test_stable_100_upgrade_preserves_records_and_starts_disconnected(self):
        c = self.connection
        stable_files = sorted(p for p in Path(migrations.__file__).parent.glob('m[0-9][0-9][0-9]_*.py')
                              if p.name < 'm008_')
        with patch('migrations.Path.glob', return_value=stable_files):
            apply(c)
        self.assertEqual(c.execute('SELECT count(*) FROM schema_migrations').fetchone()[0],7)
        c.execute("INSERT INTO users(id,name,email,password,role) VALUES (1,'Owner','owner@test','hash','owner')")
        c.execute("INSERT INTO receipts VALUES ('kept-receipt',1,'kept.png','image/png')")
        c.execute("INSERT INTO expenses(user_id,date,merchant,amount_cents,scope,category,percent,work_percent,business_percent,receipt_id) VALUES (1,'2026-10-08','Kept expense',17999,'split','Other',80,30,50,'kept-receipt')")
        c.execute("INSERT INTO billing_clients(id,name,email) VALUES (1,'Kept client','client@example.test')")
        c.execute("INSERT INTO billing_documents(kind,number,client_id,client,business,issue_date,due_date,tax_mode,lines,subtotal_cents,gst_cents,total_cents,created_at,reminders_enabled) VALUES ('invoice','INV-0042',1,'{}','{}','2026-10-08','2026-10-22','none','[]',4500,0,4500,'2026-10-08',0)")
        c.execute("INSERT INTO billing_settings VALUES ('custom-setting','keep this value')")
        c.commit()
        tables = [r[0] for r in c.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")]
        columns = {table:','.join('"'+r[1]+'"' for r in c.execute('PRAGMA table_info("'+table+'")')) for table in tables}
        before = {table:c.execute('SELECT '+columns[table]+' FROM "'+table+'"').fetchall() for table in tables}
        apply(c)
        for table, records in before.items():
            with self.subTest(table=table):
                current = c.execute('SELECT '+columns[table]+' FROM "'+table+'"').fetchall()
                self.assertEqual(current[:len(records)] if table=='schema_migrations' else current,records)
        self.assertEqual(c.execute('SELECT count(*) FROM schema_migrations').fetchone()[0],45)
        self.assertEqual(c.execute('SELECT key_encrypted,auto_sync FROM pocketsmith_connection').fetchone(),('',0))
        self.assertEqual(c.execute('SELECT count(*) FROM bank_transactions').fetchone()[0],0)
        self.assertEqual(c.execute('PRAGMA foreign_key_check').fetchall(),[])
        apply(c)
        self.assertEqual(c.execute('SELECT count(*) FROM schema_migrations').fetchone()[0],45)

    def test_modified_migration_is_rejected(self):
        apply(self.connection)
        self.connection.execute("UPDATE schema_migrations SET checksum='tampered' WHERE version='m001_core'")
        self.connection.commit()
        with self.assertRaisesRegex(RuntimeError,'modified'):
            apply(self.connection)
        self.assertFalse(self.connection.in_transaction)

    def test_budget_duration_upgrade_preserves_ids_amounts_versions_and_sequence(self):
        c = self.connection
        old_files = sorted(p for p in Path(migrations.__file__).parent.glob('m[0-9][0-9][0-9]_*.py') if p.name < 'm012_')
        with patch('migrations.Path.glob', return_value=old_files):
            apply(c)
        c.execute("INSERT INTO category_budgets(id,month,category,scope,amount_cents,version) VALUES (42,'2026-10','Other','all',120000,7),(99,'2026-11','Other','all',100,1)")
        c.execute('DELETE FROM category_budgets WHERE id=99')
        c.commit()
        apply(c)
        self.assertEqual(c.execute('SELECT id,month,category,scope,amount_cents,version,period FROM category_budgets').fetchall(),[(42,'2026-10','Other','all',120000,7,'monthly')])
        new_id=c.execute("INSERT INTO category_budgets(month,period,category,scope,amount_cents) VALUES ('2026-10','yearly','Other','all',120000)").lastrowid
        self.assertGreater(new_id,99)
        c.commit()
        apply(c)
        self.assertEqual(c.execute('SELECT count(*) FROM category_budgets').fetchone()[0],2)

    def test_future_database_is_rejected(self):
        apply(self.connection)
        self.connection.execute("INSERT INTO schema_migrations(version,checksum) VALUES ('m999_future','future')")
        self.connection.commit()
        with self.assertRaisesRegex(RuntimeError,'newer migrations'):
            apply(self.connection)

    def test_home_office_upgrade_preserves_existing_rows_and_settings(self):
        c=self.connection
        previous=sorted(p for p in Path(migrations.__file__).parent.glob('m[0-9][0-9][0-9]_*.py') if p.name<'m020_')
        with patch('migrations.Path.glob',return_value=previous): apply(c)
        self.assertEqual(c.execute('SELECT COUNT(*) FROM schema_migrations').fetchone()[0],19)
        c.execute("INSERT INTO users(id,name,email,password,role) VALUES (1,'Owner','owner@test','hash','owner')")
        c.execute("INSERT INTO receipts VALUES ('receipt',1,'kept.png','image/png')")
        c.execute("INSERT INTO expenses(user_id,date,merchant,amount_cents,scope,category,percent,work_percent,business_percent,receipt_id) VALUES (1,'2026-10-08','Kept expense',17999,'split','Other',80,30,50,'receipt')")
        c.execute("INSERT INTO login_sessions(token_hash,user_id,kind,expires) VALUES ('session',1,'full',9999999999)")
        c.execute("INSERT INTO billing_settings VALUES ('custom-setting','keep this value')")
        c.commit()
        tables=[r[0] for r in c.execute("SELECT name FROM sqlite_schema WHERE type='table' AND name NOT LIKE 'sqlite_%'")]
        columns={t:','.join('"'+r[1]+'"' for r in c.execute('PRAGMA table_info("'+t+'")')) for t in tables}
        before={t:c.execute('SELECT '+columns[t]+' FROM "'+t+'" ORDER BY rowid').fetchall() for t in tables}
        apply(c)
        for table,records in before.items():
            after=c.execute('SELECT '+columns[table]+' FROM "'+table+'" ORDER BY rowid').fetchall()
            self.assertEqual(after[:len(records)] if table=='schema_migrations' else after,records,table)
        self.assertEqual(c.execute('SELECT COUNT(*) FROM schema_migrations').fetchone()[0],45)
        self.assertEqual(c.execute('PRAGMA foreign_key_check').fetchall(),[])
        apply(c)
        self.assertEqual(c.execute('SELECT COUNT(*) FROM schema_migrations').fetchone()[0],45)

    def test_document_upgrade_preserves_all_beta_four_records(self):
        c=self.connection
        previous=sorted(p for p in Path(migrations.__file__).parent.glob('m[0-9][0-9][0-9]_*.py') if p.name<'m021_')
        with patch('migrations.Path.glob',return_value=previous): apply(c)
        c.execute("INSERT INTO users(id,name,email,password,role) VALUES (1,'Owner','owner@test','hash','owner')")
        c.execute("INSERT INTO home_office_settings(user_id,year,data,version) VALUES (1,2026,'{\"method\":\"fixed\"}',3)")
        c.execute("INSERT INTO expenses(user_id,date,merchant,amount_cents,scope,category) VALUES (1,'2026-10-08','Kept',10000,'work','Other')")
        c.commit()
        tables=[r[0] for r in c.execute("SELECT name FROM sqlite_schema WHERE type='table' AND name NOT LIKE 'sqlite_%'")]
        columns={t:','.join('"'+r[1]+'"' for r in c.execute('PRAGMA table_info("'+t+'")')) for t in tables}
        before={t:c.execute('SELECT '+columns[t]+' FROM "'+t+'" ORDER BY rowid').fetchall() for t in tables}
        apply(c)
        for table,records in before.items():
            current=c.execute('SELECT '+columns[table]+' FROM "'+table+'" ORDER BY rowid').fetchall()
            self.assertEqual(current[:len(records)] if table=='schema_migrations' else current,records)
        self.assertEqual(c.execute('SELECT count(*) FROM tax_documents').fetchone()[0],0)
        apply(c)
        self.assertEqual(c.execute('SELECT count(*) FROM schema_migrations').fetchone()[0],45)

    def test_tax_workspace_upgrade_preserves_annual_shares_and_authorship(self):
        c=self.connection
        previous=sorted(p for p in Path(migrations.__file__).parent.glob('m[0-9][0-9][0-9]_*.py') if p.name<'m025_')
        with patch('migrations.Path.glob',return_value=previous): apply(c)
        c.execute("INSERT INTO users(id,name,email,password,role) VALUES (1,'Owner','owner@test','hash','owner'),(2,'Agent','agent@test','hash','tax_agent')")
        c.execute("INSERT INTO equipment_assets(id,user_id,name,acquired,cost_cents,work_percent,business_percent) VALUES (1,1,'Tablet','2025-07-01',120000,60,20)")
        c.execute("INSERT INTO equipment_depreciation VALUES (1,2025,60000,'Reviewed',1)")
        c.execute("INSERT INTO billing_clients(id,name) VALUES (1,'Test client')")
        c.execute("INSERT INTO billing_documents(id,kind,number,issue_date,due_date,client,business,lines,tax_mode,subtotal_cents,gst_cents,total_cents,client_id,created_at) VALUES (1,'invoice','INV-1','2026-08-01','2026-08-01','{}','{}','[]','none',10000,0,10000,1,'2026-08-01')")
        c.execute("INSERT INTO billing_wording_history(document_id,version,user_id,previous,changed_at) VALUES (1,1,2,'{\"notes\":\"Prior wording\"}','2026-08-02')")
        c.commit();apply(c)
        self.assertEqual(c.execute('SELECT amount_cents,work_percent,business_percent,claimable_cents FROM equipment_depreciation').fetchone(),(60000,60,20,None))
        self.assertEqual(c.execute('SELECT COUNT(*) FROM adviser_years').fetchone()[0],0)
        c.execute('DELETE FROM users WHERE id=2');c.commit()
        record=c.execute('SELECT user_id,author_name,previous FROM billing_wording_history').fetchone()
        self.assertEqual(record[:2],(None,'Agent'));self.assertIn('Prior wording',record[2])
        self.assertEqual(c.execute('PRAGMA foreign_key_check').fetchall(),[])


class DueDateUpgradeTest(unittest.TestCase):
    def test_terms_dates_become_automatic_and_custom_dates_survive_re_adoption(self):
        c=sqlite3.connect(':memory:');self.addCleanup(c.close)
        c.execute("CREATE TABLE billing_documents(id INTEGER,kind TEXT,issue_date TEXT,due_date TEXT,client TEXT,schedule_id INTEGER)")
        c.execute("CREATE TABLE billing_schedules(id INTEGER,terms INTEGER)")
        c.execute("CREATE TABLE vehicle_journeys(scope TEXT,purpose TEXT,review_confirmed INTEGER)")
        c.execute("INSERT INTO billing_schedules VALUES (1,30)")
        for ident,due,schedule in [(1,'2024-03-05',None),(2,'2024-04-01',None),(3,'2024-03-21',1)]:
            c.execute("INSERT INTO billing_documents VALUES (?,'invoice','2024-02-20',?,?,?)",(ident,due,'{"terms":14}',schedule))
        upgrade=importlib.import_module('migrations.m024_simplify_review').upgrade;upgrade(c)
        self.assertEqual(c.execute('SELECT due_date_manual FROM billing_documents ORDER BY id').fetchall(),[(0,),(1,),(0,)])
        c.execute('UPDATE billing_documents SET due_date_manual=1 WHERE id=1');upgrade(c)
        self.assertEqual(c.execute('SELECT due_date,due_date_manual FROM billing_documents WHERE id=1').fetchone(),('2024-03-05',1))

class DocumentViewMigrationTest(unittest.TestCase):
    def test_additive_upgrade_preserves_invoice_and_cascades_optional_view(self):
        c=sqlite3.connect(':memory:');c.execute('PRAGMA foreign_keys=ON')
        previous=sorted(p for p in Path(migrations.__file__).parent.glob('m[0-9][0-9][0-9]_*.py') if p.name<'m043_')
        with patch('migrations.Path.glob',return_value=previous):apply(c)
        c.execute("INSERT INTO billing_clients(id,name) VALUES (1,'Synthetic client')")
        c.execute("INSERT INTO billing_documents(id,kind,number,client_id,client,business,issue_date,due_date,tax_mode,lines,subtotal_cents,gst_cents,total_cents,created_at) VALUES (1,'invoice','DEMO-1',1,'{}','{}','2026-12-10','2026-12-24','none','[]',8000,0,8000,'2026-12-10')")
        before=c.execute('SELECT * FROM billing_documents').fetchall();c.commit();apply(c)
        self.assertEqual(before,c.execute('SELECT * FROM billing_documents').fetchall())
        self.assertEqual(c.execute('SELECT COUNT(*) FROM billing_document_views').fetchone()[0],0)
        c.execute("INSERT INTO billing_document_views(document_id,token_hash,campaign,expires) VALUES (1,'synthetic-hash','synthetic-campaign',9999999999)")
        c.execute('DELETE FROM billing_documents WHERE id=1')
        self.assertEqual(c.execute('SELECT COUNT(*) FROM billing_document_views').fetchone()[0],0)
        self.assertEqual(c.execute('PRAGMA foreign_key_check').fetchall(),[]);c.close()


class Stable106DiskUpgradeTest(unittest.TestCase):
    def test_populated_stable_106_upgrades_on_disk_without_data_loss(self):
        from contextlib import closing
        from hashlib import sha256
        from tempfile import TemporaryDirectory

        files = sorted(Path(migrations.__file__).parent.glob('m[0-9][0-9][0-9]_*.py'))
        stable_files = [p for p in files if p.name < 'm029_']
        self.assertEqual([p.name[:4] for p in stable_files], [f'm{n:03}' for n in range(1, 29)])
        # Ordered migration names/checksums from the v1.0.6 release commit
        # c45956adac37d9bc792271375b29e88d25c2fb86.
        known_history = ''.join(f'{p.stem} {sha256(p.read_bytes()).hexdigest()}\n' for p in stable_files)
        self.assertEqual(sha256(known_history.encode()).hexdigest(),
                         '773b25b8c0306f94695eebbfd489588f53aecf7e37fec255dcd84ec30e65ee1c')

        def open_db(path):
            conn = sqlite3.connect(path)
            conn.execute('PRAGMA foreign_keys=ON')
            return closing(conn)

        def ledger(conn):
            return conn.execute('SELECT version,checksum,applied_at FROM schema_migrations ORDER BY version').fetchall()

        def healthy(conn):
            self.assertEqual(conn.execute('PRAGMA foreign_key_check').fetchall(), [])
            self.assertEqual(conn.execute('PRAGMA integrity_check').fetchall(), [('ok',)])

        with TemporaryDirectory() as tmp:
            path = Path(tmp) / 'stable-to-beta.sqlite'
            backup = Path(tmp) / 'untouched-stable-backup.sqlite'
            with open_db(path) as c:
                with patch('migrations.Path.glob', return_value=stable_files):
                    apply(c)
                c.executescript("""
                    INSERT INTO users(id,name,email,password,role) VALUES
                        (1,'Synthetic owner','owner@example.test','synthetic-hash','owner'),
                        (2,'Synthetic adviser','adviser@example.test','synthetic-hash','tax_agent');
                    INSERT INTO receipts(id,user_id,filename,mime) VALUES
                        ('example-original',1,'example.png','image/png');
                    INSERT INTO expenses(id,user_id,date,merchant,amount_cents,scope,category,status,receipt_id,work_percent,business_percent)
                    VALUES (1,1,'2026-10-08','Synthetic supplier',50000,'split','Equipment','ready','example-original',30,40);
                    INSERT INTO equipment_assets(id,user_id,name,acquired,cost_cents,work_percent,business_percent,expense_id)
                    VALUES (1,1,'Synthetic tablet','2026-10-08',50000,30,40,1);
                    INSERT INTO equipment_depreciation(asset_id,year,amount_cents,notes,confirmed,work_percent,business_percent,claimable_cents)
                    VALUES (1,2026,20000,'Synthetic reviewed basis',1,30,40,20000);
                    INSERT INTO tax_documents(id,user_id,title,filename,content_type,size_bytes,sha256,year)
                    VALUES ('example-doc',1,'Synthetic statement','example.pdf','application/pdf',99,'synthetic-checksum',2026);
                    INSERT INTO adviser_years(agent_id,year) VALUES (2,2026);
                    INSERT INTO adviser_documents(agent_id,document_id) VALUES (2,'example-doc');
                    INSERT INTO vehicles(id,user_id,name) VALUES (1,1,'Synthetic vehicle');
                    INSERT INTO vehicle_journeys(id,vehicle_id,date,origin,destination,purpose,scope,odometer_start,odometer_end,distance_m)
                    VALUES (1,1,'2026-10-08','Place A','Place B','Synthetic journey','work',100000,124000,24000);
                    INSERT INTO billing_clients(id,name) VALUES (1,'Synthetic customer');
                    INSERT INTO billing_documents(id,kind,number,state,client_id,client,business,issue_date,due_date,lines,tax_mode,subtotal_cents,gst_cents,total_cents,created_at)
                    VALUES (1,'invoice','INV-0042','paid',1,'{}','{}','2026-10-08','2026-10-22','[]','none',4500,0,4500,'2026-10-08');
                    INSERT INTO billing_payments(id,document_id,date,amount_cents,reference,request_key,created_at)
                    VALUES (1,1,'2026-10-09',4500,'Synthetic payment','synthetic-key','2026-10-09');
                    INSERT INTO login_sessions(token_hash,user_id,kind,expires)
                    VALUES ('synthetic-session',1,'auth',9999999999);
                """)
                c.commit()
                healthy(c)
                stable_ledger = ledger(c)
                self.assertEqual(len(stable_ledger), 28)
                tables = ('users','receipts','expenses','equipment_assets','equipment_depreciation',
                          'tax_documents','adviser_years','adviser_documents','vehicles','vehicle_journeys',
                          'billing_clients','billing_documents','billing_payments','login_sessions')
                queries = {}
                for table in tables:
                    columns = ','.join(f'"{r[1]}"' for r in c.execute(f'PRAGMA table_info("{table}")'))
                    queries[table] = f'SELECT {columns} FROM "{table}" ORDER BY rowid'
                before = {table:c.execute(query).fetchall() for table,query in queries.items()}
                self.assertTrue(all(before.values()))
                with open_db(backup) as target:
                    c.backup(target)

            # Exercise a closed/reopened, real on-disk stable database.
            with open_db(path) as c:
                apply(c)
                healthy(c)
                for table,query in queries.items():
                    with self.subTest(table=table):
                        self.assertEqual(c.execute(query).fetchall(),before[table])
                upgraded = ledger(c)
                self.assertEqual(upgraded[:28],stable_ledger)
                self.assertEqual([row[0] for row in upgraded],[p.stem for p in files])
                self.assertIn('m043_document_views',[row[0] for row in upgraded])
                post_upgrade = list(c.iterdump())

            with open_db(path) as c:
                apply(c)
                self.assertEqual(ledger(c),upgraded)
                self.assertEqual(list(c.iterdump()),post_upgrade)
                healthy(c)
                with patch('migrations.Path.glob', return_value=stable_files):
                    with self.assertRaisesRegex(RuntimeError,'Database has newer migrations'):
                        apply(c)
                self.assertEqual(list(c.iterdump()),post_upgrade)

            with open_db(backup) as c:
                with patch('migrations.Path.glob', return_value=stable_files):
                    apply(c)
                self.assertEqual(ledger(c),stable_ledger)
                self.assertEqual({table:c.execute(query).fetchall() for table,query in queries.items()},before)
                healthy(c)
