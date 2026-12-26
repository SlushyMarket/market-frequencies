import base64, pathlib, subprocess, tempfile, unittest
from adaptive import canonical, sign, Reject
from adaptive_v2 import verify_envelope
class PublicSignatureTests(unittest.TestCase):
    def test_ed25519_and_tamper_and_legacy_downgrade(self):
        with tempfile.TemporaryDirectory() as d:
            p=pathlib.Path(d); payload={"station":"Pyth","text":"Pith’s voice","version":23}
            def cmd(*args):return subprocess.check_output(["openssl",*args],stderr=subprocess.DEVNULL)
            cmd("genpkey","-algorithm","Ed25519","-out",str(p/"key"))
            pub=cmd("pkey","-in",str(p/"key"),"-pubout","-outform","DER")
            key="ed25519:"+base64.b64encode(pub).decode()
            (p/"data").write_bytes(canonical(payload))
            sig=cmd("pkeyutl","-sign","-rawin","-inkey",str(p/"key"),"-in",str(p/"data"))
            envelope={"payload":payload,"ed25519_signature":base64.b64encode(sig).decode()}
            self.assertEqual(verify_envelope(envelope,key),payload)
            with self.assertRaises(Reject):verify_envelope({**envelope,"payload":{**payload,"version":24}},key)
            with self.assertRaises(Reject):verify_envelope(sign(payload,key),key)
            with self.assertRaises(Reject):verify_envelope(envelope,"ed25519:bad")
