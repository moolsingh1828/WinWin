import unittest
import json
import threading
from urllib.request import Request, urlopen
from urllib.error import HTTPError
from unittest.mock import patch
import StartReelDesk as app

BASE = dict(skin='CF8050', hair='492337', coat='147E84', iris='487F75', yaw=-21,
            quality='Draft', cut='Buns', accessory='None', mood='Wonder', lighting='Cozy')


PERSON=dict(x=-1.4, depth=0, scale=100, design=BASE, name='local only')
PROP=dict(kind='Bench', x=1, depth=1.35)
STAGE=dict(location='Bedroom',time='Night',angle=12,lens=60,height=6,quality='Draft',
           actors=[PERSON,dict(PERSON,x=1.4)],props=[PROP,dict(PROP,kind='Bookshelf',x=-3.25)])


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

    def request(self, origin=app.URL, path='/still', **changes):
        return urlopen(Request(self.url + path, data=json.dumps({**BASE, **changes}).encode(),
                               headers={'Content-Type':'application/json', 'Host':app.HOST, 'Origin':origin}))

    def test_stages(self):
        for room in ('Office','Classroom','Street','Bedroom'):
            for time in ('Day','Night'):
                checked=app.check_scene(dict(STAGE,location=room,time=time))
                self.assertEqual(checked['width'],288)
                self.assertEqual(len(checked['actors']),2)
                self.assertNotIn('name',checked['actors'][0])
        for change in [dict(time='Mars'),dict(location='Unknown'),dict(lens=400),
                       dict(angle=float('nan')),dict(height=True),dict(actors=[PERSON]*5),
                       dict(actors=[dict(PERSON,x=42)]),dict(actors=[dict(PERSON,scale=0)]),
                       dict(props=[PROP]*9),dict(props=[dict(PROP,kind='invalid')])]:
            with self.assertRaises(ValueError):
                app.check_scene(dict(STAGE,**change))
        self.assertEqual(app.check_scene(dict(STAGE,actors=[]))['actors'],[])

    def test_scene_routes(self):
        with patch.object(app,'blender',return_value='blender'), patch.object(app,'render',return_value=b'ok') as job:
            for path in ['/scene','/scene-model']:
                with self.request(path=path,**STAGE) as response:
                    self.assertEqual(response.read(),b'ok')
                    self.assertEqual(job.call_args.kwargs['editable'],path=='/scene-model')
            with self.assertRaises(HTTPError) as err:
                self.request(path='/scene',**dict(STAGE,actors=[PERSON]*5))
            self.assertEqual(err.exception.code,400)

    @unittest.skipUnless(__import__('os').getenv('REELDESK_INTEGRATION')=='1','real Blender scene test')
    def test_blender_set(self):
        with self.request(path='/scene',**STAGE) as response:
            data=response.read()
            self.assertTrue(data.startswith(b'\x89PNG'))
            self.assertEqual((int.from_bytes(data[16:20],'big'),int.from_bytes(data[20:24],'big')),(288,512))
        with self.request(path='/scene-model',**dict(STAGE,actors=[],location='Office')) as response:
            data=response.read()
            self.assertGreater(len(data),10000)
            self.assertTrue(data.startswith((b'BLENDER',b'\x28\xb5\x2f\xfd',b'\x1f\x8b')))

    def test_limits(self):
        for issue in [dict(yaw=181),dict(yaw=-181),dict(yaw=True),dict(coat='red'),dict(cut='bad'),dict(quality='Ultra')]:
            with self.assertRaises(ValueError):
                app.check({**BASE, **issue})
        self.assertEqual(app.check(dict(BASE, samples=999))['samples'],10)

    def test_face_and_turntable(self):
        self.assertEqual(app.check(BASE)['eyes'],'Standard')
        for angle in [-180,-90,0,45,90,180]:
            for mood in ('Angry','Sad','Confused','Laugh'):
                data=app.check(dict(BASE, yaw=angle, mood=mood, eyes='Large',
                                    jaw='Tapered', nose='Small', brows='Bold', freckles='Off'))
                self.assertEqual((data['yaw'],data['mood']),(angle,mood))
        for key in ('eyes','jaw','nose','brows','freckles','mood'):
            with self.assertRaises(ValueError):
                app.check({**BASE, key:'unknown'})

    def test_character_options(self):
        legacy = app.check(BASE)
        self.assertEqual(legacy['framing'], 'Portrait')
        for age in ('Child','Youth','Adult','Elder'):
            scene = app.check(dict(BASE, framing='Full body', age=age, build='Slim',
                                   outfit='Varsity', accessory='Glasses'))
            self.assertEqual(scene['age'], age)
        for key in ('framing','age','build','outfit','trim','trousers'):
            with self.assertRaises(ValueError):
                app.check({**BASE, key:'invalid'})

    def test_model(self):
        with patch.object(app,'blender',return_value='blender'), patch.object(app,'render',return_value=b'MODEL') as job:
            with self.request(path='/model',framing='Full body') as response:
                self.assertEqual(response.headers['Content-Type'],'application/octet-stream')
                self.assertEqual(response.read(),b'MODEL')
            self.assertTrue(job.call_args.kwargs['editable'])

    def test_origin(self):
        with self.assertRaises(HTTPError) as err:
            self.request(origin='https://example.org')
        self.assertEqual(err.exception.code,403)

    def test_still(self):
        with patch.object(app,'blender',return_value='blender'), patch.object(app,'render',return_value=b'PNG'):
            with self.request(framing='Full body',age='Elder',outfit='Turtleneck', yaw=90, mood='Laugh') as response:
                self.assertEqual(response.headers['Content-Type'],'image/png')
                self.assertEqual(response.read(),b'PNG')

    @unittest.skipUnless(__import__('os').getenv('REELDESK_INTEGRATION')=='1', 'optional real CPU render')
    def test_blender(self):
        with self.request(framing='Full body',age='Elder',outfit='Turtleneck', yaw=90, mood='Laugh') as response:
            png=response.read()
            self.assertTrue(png.startswith(b'\x89PNG'))
            self.assertEqual(int.from_bytes(png[16:20],'big'),320)


    @unittest.skipUnless(__import__('os').getenv('REELDESK_INTEGRATION')=='1', 'optional Blender export')
    def test_export(self):
        with self.request(path='/model',framing='Full body',age='Child',build='Broad', eyes='Compact', mood='Angry', yaw=180) as response:
            data=response.read()
            self.assertGreater(len(data),10000)
            self.assertTrue(data.startswith((b'BLENDER',b'\x28\xb5\x2f\xfd',b'\x1f\x8b')))


if __name__ == '__main__':
    unittest.main()
