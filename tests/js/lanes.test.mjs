import test from "node:test";
import assert from "node:assert/strict";
import { pickLanes } from "../../docs/js/engine.js";
import { barText } from "../../docs/js/show-data.js";

test("szybka analiza: kilka silników na komputerze, jeden na telefonie", () => {
  assert.equal(pickLanes(8, false), 4);
  assert.equal(pickLanes(16, false), 6);
  assert.equal(pickLanes(2, false), 1);
  assert.equal(pickLanes(8, true), 1);
});
test("ocena na pasku mieści się w czterech znakach", () => {
  assert.deepEqual([40, -370, 1510, -9950, 10000].map(barText), ["+0.4", "−3.7", "+15", "−M5", "1-0"]);
});
