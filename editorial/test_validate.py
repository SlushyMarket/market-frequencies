import unittest
from validate import validate, TOKENS

class EditorialTests(unittest.TestCase):
    def test_repeated_dialogue(self):
        turns = [{"speaker":"Slushy","text":"The latest market snapshot shows a change in price. How should we interpret this movement relative to the rest of the ecosystem?"},
                 {"speaker":"Dusty","text":"That is the net price movement. Our historical radar looks for departures from recent market behavior, rather than treating every price move as a discovery."}]
        data={token:{"dialogue":turns} for token in TOKENS}
        self.assertTrue(any("repeated" in e for e in validate(data)))
    def test_missing_tokens(self):
        self.assertTrue(validate({}))
    def test_invalid_turns(self):
        self.assertTrue(validate({token:{"dialogue":[]} for token in TOKENS}))

if __name__=="__main__":
    unittest.main()
