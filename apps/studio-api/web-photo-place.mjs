// Advisory place check for web photos. Many US places share a name (Homewood,
// Illinois and Homewood, Pittsburgh), so compare the state named by the photo's
// own source with the state of the Idea or its Content Profile.
const STATES = ["Alabama","Alaska","Arizona","Arkansas","California","Colorado","Connecticut","Delaware","Florida","Georgia","Hawaii","Idaho","Illinois","Indiana","Iowa","Kansas","Kentucky","Louisiana","Maine","Maryland","Massachusetts","Michigan","Minnesota","Mississippi","Missouri","Montana","Nebraska","Nevada","New Hampshire","New Jersey","New Mexico","New York","North Carolina","North Dakota","Ohio","Oklahoma","Oregon","Pennsylvania","Rhode Island","South Carolina","South Dakota","Tennessee","Texas","Utah","Vermont","West Virginia","Virginia","Washington state","Wisconsin","Wyoming"];
const CITIES = { Chicago:"Illinois", "Los Angeles":"California", Hollywood:"California", "Santa Monica":"California", "San Francisco":"California", "San Diego":"California", Sacramento:"California", Oakland:"California", Miami:"Florida", Orlando:"Florida", Tampa:"Florida", NYC:"New York", Manhattan:"New York", Brooklyn:"New York", Pittsburgh:"Pennsylvania", Philadelphia:"Pennsylvania", Boston:"Massachusetts", Detroit:"Michigan", Cleveland:"Ohio", Cincinnati:"Ohio", Milwaukee:"Wisconsin", Minneapolis:"Minnesota", "St. Louis":"Missouri", Indianapolis:"Indiana", Birmingham:"Alabama", Atlanta:"Georgia", Baltimore:"Maryland", Houston:"Texas", Dallas:"Texas", Austin:"Texas", "San Antonio":"Texas", Denver:"Colorado", Seattle:"Washington state", Phoenix:"Arizona", "Las Vegas":"Nevada", "New Orleans":"Louisiana", Nashville:"Tennessee", Memphis:"Tennessee", "Washington, D.C.":"Washington, D.C." };
const has = (value, name) => new RegExp("(^|[^\\p{L}])" + name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "(?![\\p{L}])", "u").test(value);

export function placesNamed(value) {
  let rest = String(value ?? "");
  const places = [];
  for (const [city, state] of Object.entries(CITIES)) if (has(rest, city)) places.push({ city, state });
  for (const state of STATES) {
    if (!has(rest, state)) continue;
    if (state === "West Virginia") rest = rest.replaceAll(state, " ");
    if (!places.some(place => place.state === state)) places.push({ city: null, state });
  }
  return places;
}

const label = place => place.city && place.city !== place.state ? `${place.city}, ${place.state}` : place.state;

/** Null when the source names no place, or names the expected state too. */
export function placeMismatch(sourceText, ...expectedTexts) {
  const expected = new Set(expectedTexts.flatMap(placesNamed).map(place => place.state));
  const found = placesNamed(sourceText);
  if (!expected.size || !found.length || found.some(place => expected.has(place.state))) return null;
  return { place: label(found[0]), expected: [...expected].join(" or ") };
}

/** Library name from the source, carrying its place so the classifier does not guess one. */
export function webPhotoAssetName(photo) {
  const title = String(photo?.title || "").replace(/[\\/\0]/g, " ").replace(/\s+/g, " ").trim().slice(0, 75).trim() || "Untitled";
  const place = placesNamed([photo?.title, photo?.description, photo?.categories].join(" | "))[0];
  const missing = place && !has(title, place.city || place.state) ? `, ${label(place)}` : "";
  return `${title}${missing} web photo`;
}
