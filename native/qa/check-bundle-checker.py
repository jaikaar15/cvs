#!/usr/bin/env python3
import importlib.util
import plistlib
import tempfile
import unittest
from pathlib import Path
spec = importlib.util.spec_from_file_location('bundle_check', Path(__file__).with_name('check-production-bundle.py'))
checker = importlib.util.module_from_spec(spec)
spec.loader.exec_module(checker)

class BundleCheckerTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.bundle = Path(self.temp.name) / 'CVS.app'
        self.contents = self.bundle / 'Contents'
        (self.contents / 'MacOS').mkdir(parents=True)
        (self.contents / 'Resources/site').mkdir(parents=True)
        self.info = {'CFBundleIdentifier': 'local.cvs.simulator', 'CFBundleExecutable': 'CVS'}
        self.write_info()
        (self.contents / 'MacOS/CVS').write_bytes(b'normal executable fixture')
        (self.contents / 'Resources/site/index.html').write_text('<html>CVS</html>')
    def write_info(self):
        (self.contents / 'Info.plist').write_bytes(plistlib.dumps(self.info))
    def test_normal_fixture(self):
        self.assertEqual(checker.check_bundle(self.bundle), self.info)
    def test_qa_bundle(self):
        self.info['CVSStorageQA'] = True
        self.write_info()
        with self.assertRaisesRegex(ValueError, 'QA-only Info'):
            checker.check_bundle(self.bundle)
    def test_compiled_qa_marker_across_read_boundary(self):
        (self.contents / 'MacOS/CVS').write_bytes(b'\0' * (1024 * 1024 - 3) + b'--disposable-account')
        with self.assertRaisesRegex(ValueError, 'QA marker'):
            checker.check_bundle(self.bundle)
    def test_accidentally_packaged_resource(self):
        (self.contents / 'Resources/storage-ops.js').write_bytes(b'')
        with self.assertRaisesRegex(ValueError, 'QA-only file'):
            checker.check_bundle(self.bundle)
    def test_marker_in_site(self):
        (self.contents / 'Resources/site/main.js').write_bytes(b'cvs.native-storage-qa.v1')
        with self.assertRaisesRegex(ValueError, 'QA marker'):
            checker.check_bundle(self.bundle)
    def test_external_resource_symlink(self):
        target = Path(self.temp.name) / 'outside.js'
        target.write_bytes(b'cvs.native-storage-qa.v1')
        (self.contents / 'Resources/server.mjs').symlink_to(target)
        with self.assertRaisesRegex(ValueError, 'External bundle symlink'):
            checker.check_bundle(self.bundle)
    def test_incomplete_or_wrong_bundle(self):
        (self.contents / 'Resources/site/index.html').unlink()
        with self.assertRaisesRegex(ValueError, 'Missing CVS'):
            checker.check_bundle(self.bundle)
        self.info['CFBundleIdentifier'] = 'other.application'
        self.write_info()
        with self.assertRaisesRegex(ValueError, 'Expected a normal'):
            checker.check_bundle(self.bundle)

if __name__ == '__main__':
    unittest.main()
