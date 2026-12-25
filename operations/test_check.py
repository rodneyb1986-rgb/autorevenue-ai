import unittest
from unittest.mock import patch, MagicMock
import check

class Checks(unittest.TestCase):
    def test_empty_fails(self):
        self.assertFalse(check.run({})["ok"])
    def test_non_https_fails(self):
        self.assertFalse(check.probe("test","http://example.com")["ok"])
    @patch("check.urllib.request.urlopen")
    def test_success(self, opener):
        response=MagicMock()
        response.status=200
        opener.return_value.__enter__.return_value=response
        self.assertTrue(check.probe("test","https://example.com")["ok"])
    @patch("check.time.sleep")
    @patch("check.urllib.request.urlopen",side_effect=TimeoutError)
    def test_retry(self, opener, sleep):
        self.assertFalse(check.probe("test","https://example.com")["ok"])
        self.assertEqual(opener.call_count,2)

if __name__=="__main__":
    unittest.main()
