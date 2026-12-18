import unittest
from pronunciation import spoken


class PronunciationTests(unittest.TestCase):
    def test_pyth(self):
        self.assertEqual(spoken("Pyth's token return is up."), "Pith's token return is up.")
        self.assertEqual(spoken("PYTH ranks 4"), "Pith ranks 4")

    def test_jito(self):
        self.assertEqual(spoken("Jito is up 2.80 percent."), "Jeeto is up 2.80 percent.")

    def test_other_words_unchanged(self):
        text = "Python and Jitos are not token names. JTO is a ticker."
        self.assertEqual(spoken(text), text)


if __name__ == "__main__":
    unittest.main()
