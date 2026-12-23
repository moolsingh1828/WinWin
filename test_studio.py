import unittest
import json
import threading
from urllib.request import Request, urlopen
from urllib.error import HTTPError
from unittest.mock import patch
import StartReelDesk as app

BASE = dict(skin='CF8050', hair='492337', coat='147E84', iris='487F75', yaw=-21,
            quality='Draft', cut='Buns', accessory='None', mood='Wonder', lighting='Cozy')


class Studio(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = app.ThreadingHTTPServer(('127.0.0.1', 0), app.Editor)
        cls.url = 'http://127.0.0.1:%d' % cls.server.server_port
        threading.Thread(target=cls.server.serve_forever, daemon=True).start()

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()

    def request(self, origin=app.URL, **changes):
        return urlopen(Request(self.url + '/still', data=json.dumps({**BASE, **changes}).encode(),
                               headers={'Content-Type':'application/json', 'Host':app.HOST, 'Origin':origin}))

    def test_limits(self):
        for issue in [dict(yaw=45),dict(coat='red'),dict(cut='bad'),dict(quality='Ultra')]:
            with self.assertRaises(ValueError):
                app.check({**BASE, **issue})
        self.assertEqual(app.check(dict(BASE, samples=999))['samples'],10)

    def test_origin(self):
        with self.assertRaises(HTTPError) as err:
            self.request(origin='https://example.org')
        self.assertEqual(err.exception.code,403)

    def test_still(self):
        with patch.object(app,'blender',return_value='blender'), patch.object(app,'render',return_value=b'PNG'):
            with self.request() as response:
                self.assertEqual(response.headers['Content-Type'],'image/png')
                self.assertEqual(response.read(),b'PNG')

    @unittest.skipUnless(__import__('os').getenv('REELDESK_INTEGRATION')=='1', 'optional real CPU render')
    def test_blender(self):
        with self.request() as response:
            png=response.read()
            self.assertTrue(png.startswith(b'\x89PNG'))
            self.assertEqual(int.from_bytes(png[16:20],'big'),320)


if __name__ == '__main__':
    unittest.main()
