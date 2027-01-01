import test from "node:test";
import assert from "node:assert/strict";
import { acquisitionPhotoLocationMatches, buildIdeaLibraryKeys, ideaStatedPlace } from "./idea-photo-wait.mjs";
import { ideaLibraryMatchKeys } from "./worker-functions-01.mjs";

const brief = (title, extra = "", place = title) => ({
  Candidate_Title: title,
  Idea_Summary: `${extra} Primary location: ${place}. Await owner-supplied or owner-selected imagery before Production.`,
});
const photo = (name, location = "") => ({ "Asset Name": name, Location: location });

// Exact pairs found in the Dec 30-31 batch.
const wrong = [
  [brief("The Cloisters", "Discover medieval art in Fort Tryon Park. Suggested shots: garden details and Hudson River views."), "Gantry Plaza 12"],
  [brief("Watts Towers", "Suggested shots: towering spires and wide views."), "Walt Disney Concert Hall 5"],
  [brief("Stiltsville", "Explore the distinctive houses over Biscayne Bay. Suggested shots: open water."), "Palmetto Bay 11"],
  [brief("Hollyhock House", "Frank Lloyd Wright's landmark in Barnsdall Park."), "Echo Park 20"],
  [brief("Heritage Square Museum"), "Outdoor Movies 5"],
  [brief("Historic Hampton House"), "Hialeah, Miami 2"],
  [brief("Louis Armstrong House Museum"), "Gantry Plaza 4"],
];
const right = [
  [brief("Rancho Los Cerritos"), "Rancho Los Cerritos 5"],
  [brief("The Gamble House"), "Gamble House 6"],
  [brief("Garden of the Phoenix"), "Garden of the Phoenix (Osaka Garden) 6"],
  [brief("The Japanese Garden at Sepulveda Basin"), "Japanese Garden at Sepulveda Basin 1"],
  [brief("Charnley-Persky House"), "Charnley-Persky House 11"],
  [brief("Alfred Caldwell Lily Pool"), "Alfred Caldwell Lily Pool 3"],
];

test("an Idea naming a place only in its text never takes photos of another place", () => {
  for (const [idea, name] of wrong) assert.equal(acquisitionPhotoLocationMatches(idea, photo(name)), false, `${idea.Candidate_Title} <- ${name}`);
});

test("correctly named photos still match, by name or by Location", () => {
  for (const [idea, name] of right) assert.equal(acquisitionPhotoLocationMatches(idea, photo(name)), true, `${idea.Candidate_Title} <- ${name}`);
  assert.equal(acquisitionPhotoLocationMatches(brief("The Cloisters"), photo("IMG 1", "The Cloisters, New York")), true);
});

test("the stated place wins over a broader structured neighborhood", () => {
  const idea = { ...brief("Gold Coast Railroad Museum"), Primary_Location: "Gold Coast" };
  assert.equal(acquisitionPhotoLocationMatches(idea, photo("Mansions 1", "Gold Coast, Chicago")), false);
  assert.equal(acquisitionPhotoLocationMatches(idea, photo("Gold Coast Railroad Museum 1")), true);
});

test("an Idea waiting for new photos with no named place is never filled from the library", () => {
  const idea = { Candidate_Title: "Sourdough scoring", Idea_Summary: "Show four scoring patterns. Await owner-supplied or owner-selected imagery before Production." };
  assert.equal(acquisitionPhotoLocationMatches(idea, photo("Sourdough scoring patterns 1")), false);
});

test("Ideas without a stated place keep their existing behavior", () => {
  assert.equal(ideaStatedPlace("A walk through Pilsen murals."), "");
  assert.equal(acquisitionPhotoLocationMatches({ Primary_Location: "Chicago", Idea_Summary: "Winter skyline." }, {}), true);
  assert.equal(acquisitionPhotoLocationMatches({ Candidate_Title: "Best Winter View?", Idea_Summary: "Favorite skyline views." }, {}), true);
});

test("library search looks for the stated place in both matcher copies", () => {
  const idea = brief("The Cloisters", "Fort Tryon Park and Hudson River views.");
  assert.ok(buildIdeaLibraryKeys({ title: idea.Candidate_Title, summary: idea.Idea_Summary }).placeKeys.includes("cloisters"));
  assert.ok(ideaLibraryMatchKeys({ fields: idea }).placeKeys.includes("cloisters"));
});
