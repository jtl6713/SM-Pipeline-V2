// #5787 exact authoritative owner-retirement events. Read-only, NOT publication proof.
// Canonical current state and hold audit confirmed in two indexed, exact 84-output
// aggregate reads at 2026-12-30T14:13:04.383248Z and 14:13:33.182447Z.
// Each held event is unique, same source/actor/reason, and 54.989–90.483ms after
// its database hold timestamp. Generic updated_at predates hold: it is NOT the
// hold generation. Preserve exact microseconds of the actual held transaction.
// No future output, generic skipped record or unproved hold qualifies.
export const FACEBOOK_STORY_RETIREMENT_AUDITED_AT = Date.parse("2026-12-30T14:13:33.182447Z");
export const FACEBOOK_STORY_RETIREMENT_REASON = "Retired by owner: this Story was already posted; Facebook link was never saved.";
const note="past-due-arm: counted FB Story with no media id stays unpublished (no replay)";
const stage="FACEBOOK_STORY_REMOTE_VERIFICATION_PENDING";
// [number, canonical record ID, output UUID, profile UUID, hold generation,
// exact audit event time, original dispatch count, original dispatch time]
const data = [
 [1929,"recw4pTyXRaMy2pff","35f81146-4b7a-4509-a41d-8ff760437d82","65e9071a-d2fd-4898-88a4-111bf8a3bfb5","2026-12-27T16:53:59.962483+00:00","2026-12-27T16:54:00.039487+00:00","1","2026-11-14T10:30:31.516Z"],
 [2074,"recqvkQJ8WfPsm7tg","01f7e624-d36c-4f36-8457-8d5a260a8be7","65e9071a-d2fd-4898-88a4-111bf8a3bfb5","2026-12-27T16:54:00.009593+00:00","2026-12-27T16:54:00.069641+00:00","1","2026-11-13T21:31:55.924Z"],
 [2146,"recHsdUgCz4EfuIlv","9270bfc7-da8b-46b1-b165-44df8f3990fc","65e9071a-d2fd-4898-88a4-111bf8a3bfb5","2026-12-27T16:53:59.996257+00:00","2026-12-27T16:54:00.059681+00:00","1","2026-11-14T21:33:02.920Z"],
 [4794,"reczRSnt2qcUZDorw","59ac83b5-f5e5-4e6a-af59-9ba05b80f096","aa4b857d-e588-46aa-97ba-77cdd3c25dff","2026-12-27T16:53:59.954619+00:00","2026-12-27T16:54:00.035126+00:00","1","2026-10-19T03:34:17.607Z"],
 [4813,"rec6aI9SWoDhnrIto","73da987c-abb3-48d9-8893-ed7a89d083a7","aa4b857d-e588-46aa-97ba-77cdd3c25dff","2026-12-27T16:54:00.013206+00:00","2026-12-27T16:54:00.072003+00:00","1","2026-10-19T03:33:03.297Z"],
 [4832,"recLjXROwEWWw7SBT","44f2ed35-4bbd-429d-93a8-bc7dfe887bb9","3d0d5221-9e53-4513-972c-67b70963a97d","2026-12-27T16:53:59.963712+00:00","2026-12-27T16:54:00.040068+00:00","1","2026-10-19T00:43:00.115Z"],
 [5149,"rec2oRb3qREZe7cKw","0f4f9ac5-671e-4794-ac51-382b9257aea9","3d0d5221-9e53-4513-972c-67b70963a97d","2026-12-27T16:53:59.968579+00:00","2026-12-27T16:54:00.042378+00:00","2","2026-11-18T17:40:41.218Z"],
 [5287,"recECgu65F1FjofEl","86359cf8-06d4-446c-b2f6-ff7db2d508d9","65e9071a-d2fd-4898-88a4-111bf8a3bfb5","2026-12-27T16:54:00.012122+00:00","2026-12-27T16:54:00.071432+00:00","2","2026-11-13T21:42:13.102Z"],
 [5323,"rec6a9ud9XPyCxbaB","9ece203e-52fb-4d2c-9ea6-178c3c4b15ed","65e9071a-d2fd-4898-88a4-111bf8a3bfb5","2026-12-27T16:53:59.958975+00:00","2026-12-27T16:54:00.037654+00:00","2","2026-11-14T10:40:24.188Z"],
 [5453,"recMH1LFHacAFJGkO","d297abaf-5b27-4ca4-ba7f-88ddb0496e60","65e9071a-d2fd-4898-88a4-111bf8a3bfb5","2026-12-27T16:53:59.953034+00:00","2026-12-27T16:54:00.034303+00:00","2","2026-11-14T21:42:36.529Z"],
 [5525,"recmDAeS8wLpEIPj5","28d20184-f3c5-457d-ad04-f39669fa1a47","65e9071a-d2fd-4898-88a4-111bf8a3bfb5","2026-12-27T16:53:59.956819+00:00","2026-12-27T16:54:00.036478+00:00","1","2026-10-18T04:10:25.592Z"],
 [5574,"recVjKgehO9XRRxBC","facac7c5-2595-4bd6-a4c5-07bce4757a68","65e9071a-d2fd-4898-88a4-111bf8a3bfb5","2026-12-27T16:53:59.960248+00:00","2026-12-27T16:54:00.038328+00:00","2","2026-11-14T00:55:21.353Z"],
 [5780,"recBceSabIC7C2eqa","f784ccdf-8a8a-464c-925a-99236ff0a84b","63c2e81b-0cd1-423d-a033-11366e69bdee","2026-12-27T16:53:59.990257+00:00","2026-12-27T16:54:00.055629+00:00","1","2026-10-18T16:57:32.305Z"],
 [5889,"recleocMAZsrBhCyl","57a20e77-ddf5-45ee-9460-a98f34686840","aa4b857d-e588-46aa-97ba-77cdd3c25dff","2026-12-27T16:53:59.992644+00:00","2026-12-27T16:54:00.057373+00:00","2","2026-11-18T13:40:30.869Z"],
 [5987,"recMGEhJU141QhiYL","8f51d050-0ac0-47fa-a7d4-e32f1159b981","65e9071a-d2fd-4898-88a4-111bf8a3bfb5","2026-12-27T16:53:59.957822+00:00","2026-12-27T16:54:00.037059+00:00","1","2026-10-18T14:59:37.345Z"],
 [6654,"recvFO4K5VhRY4XrQ","01343350-e827-4177-ad4f-b46d2f7394fd","65e9071a-d2fd-4898-88a4-111bf8a3bfb5","2026-12-27T16:54:00.018701+00:00","2026-12-27T16:54:00.076044+00:00","1","2026-10-19T21:07:42.852Z"],
 [7016,"recLttGfu3YKK9uEk","ab78cd2d-6aff-41c9-b335-2ce9d4170c32","aa4b857d-e588-46aa-97ba-77cdd3c25dff","2026-12-27T16:53:59.975032+00:00","2026-12-27T16:54:00.045954+00:00","1","2026-10-20T02:23:02.003Z"],
 [7097,"recyDwUVGrJKSHY9m","10c6c53c-457e-4ea0-ae6c-85cb9350e4f5","aa4b857d-e588-46aa-97ba-77cdd3c25dff","2026-12-27T16:53:59.982977+00:00","2026-12-27T16:54:00.050684+00:00","1","2026-10-20T13:10:41.292Z"],
 [7103,"recIatHA02ulWLbWN","142ca7c5-7c89-48e2-a03b-55ad6fc45dc6","aa4b857d-e588-46aa-97ba-77cdd3c25dff","2026-12-27T16:54:00.01697+00:00","2026-12-27T16:54:00.074847+00:00","1","2026-10-20T02:20:11.063Z"],
 [7109,"recRVEVah8pPVlDZi","b9ba2546-e862-4e66-94c5-57b1a64c4195","aa4b857d-e588-46aa-97ba-77cdd3c25dff","2026-12-27T16:53:59.982059+00:00","2026-12-27T16:54:00.049999+00:00","1","2026-10-20T02:25:07.389Z"],
 [7121,"receeN2imPWfWpIU9","aef1e8c5-d874-4328-80dc-c70a1fdbc380","aa4b857d-e588-46aa-97ba-77cdd3c25dff","2026-12-27T16:53:59.991813+00:00","2026-12-27T16:54:00.056784+00:00","1","2026-10-20T02:17:47.483Z"],
 [7127,"recYLZKqnLD43Gbos","f9bc5dd1-93ba-4b29-a4aa-bf81de09dc62","aa4b857d-e588-46aa-97ba-77cdd3c25dff","2026-12-27T16:53:59.989431+00:00","2026-12-27T16:54:00.055052+00:00","1","2026-10-20T02:18:09.785Z"],
 [7133,"recVvL6fKZJmsKKlp","33ac77f4-f2b2-476d-b0d2-aa0eab5fe4ec","aa4b857d-e588-46aa-97ba-77cdd3c25dff","2026-12-27T16:53:59.976968+00:00","2026-12-27T16:54:00.047111+00:00","1","2026-10-20T02:24:29.807Z"],
 [7145,"recRkBSu2FLIKpx8N","378eba15-387a-4344-814e-0a17af05c071","aa4b857d-e588-46aa-97ba-77cdd3c25dff","2026-12-27T16:53:59.993715+00:00","2026-12-27T16:54:00.057941+00:00","1","2026-10-20T02:25:55.714Z"],
 [7164,"recdvhOIDLPDIgcyx","8b049fe5-8c92-4ded-bc4a-3bc4c401f193","aa4b857d-e588-46aa-97ba-77cdd3c25dff","2026-12-27T16:53:59.951719+00:00","2026-12-27T16:54:00.033526+00:00","1","2026-10-20T16:09:09.627Z"],
 [7170,"reckHNNZdMtKQWsW1","876705da-945a-4f3b-944f-562e062d92d9","aa4b857d-e588-46aa-97ba-77cdd3c25dff","2026-12-27T16:54:00.007966+00:00","2026-12-27T16:54:00.068487+00:00","1","2026-10-20T16:07:00.174Z"],
 [7182,"recuWRFlZlJY3ilIE","ba12d8b4-9b9c-4154-b6e6-dc8451787ff8","aa4b857d-e588-46aa-97ba-77cdd3c25dff","2026-12-27T16:53:59.977986+00:00","2026-12-27T16:54:00.047676+00:00","1","2026-10-20T16:07:47.319Z"],
 [7194,"reciTL561gK0h8teF","6277a04d-97c0-4416-ad04-083811e8cb2f","65e9071a-d2fd-4898-88a4-111bf8a3bfb5","2026-12-27T16:53:59.937078+00:00","2026-12-27T16:54:00.027561+00:00","1","2026-10-20T19:05:42.820Z"],
 [7386,"recxM4q5juzbY48zw","4f83409e-5296-4c27-85cc-72d80d4d61d5","65e9071a-d2fd-4898-88a4-111bf8a3bfb5","2026-12-27T16:54:00.008757+00:00","2026-12-27T16:54:00.069056+00:00","1","2026-10-20T18:52:33.607Z"],
 [7416,"reclWAXnscojxf0Go","8aa999bc-9e3c-49d4-b689-6ad1c2fd8b14","65e9071a-d2fd-4898-88a4-111bf8a3bfb5","2026-12-27T16:53:59.964869+00:00","2026-12-27T16:54:00.040664+00:00","1","2026-10-20T18:46:45.908Z"],
 [7465,"recw0UuT6Sg5mOgiT","675a242a-c4cd-4bb1-9222-727492cb4d87","aa4b857d-e588-46aa-97ba-77cdd3c25dff","2026-12-27T16:54:00.021982+00:00","2026-12-27T16:54:00.07846+00:00","1","2026-10-20T20:26:17.938Z"],
 [7471,"recOTbyLcYztYtvnQ","11d9d049-4201-4c6b-a614-05a4c6d555eb","aa4b857d-e588-46aa-97ba-77cdd3c25dff","2026-12-27T16:54:00.021141+00:00","2026-12-27T16:54:00.077864+00:00","1","2026-10-20T20:18:30.027Z"],
 [7487,"rec1XZ6w2KMxDdfHd","0d1b550b-20c7-431a-87db-1c49ff8f8f26","65e9071a-d2fd-4898-88a4-111bf8a3bfb5","2026-12-27T16:54:00.013995+00:00","2026-12-27T16:54:00.072588+00:00","1","2026-10-20T18:56:12.547Z"],
 [7489,"recaf5cA07HkLqTAq","3010d65a-4834-40dc-97f9-295a7b3c0174","65e9071a-d2fd-4898-88a4-111bf8a3bfb5","2026-12-27T16:53:59.985821+00:00","2026-12-27T16:54:00.052587+00:00","1","2026-10-20T18:45:48.100Z"],
 [7495,"recUrYrDRBTi41I62","2b359989-58f2-4cdd-962f-03f7aaa21b5b","65e9071a-d2fd-4898-88a4-111bf8a3bfb5","2026-12-27T16:54:00.00713+00:00","2026-12-27T16:54:00.06791+00:00","1","2026-10-20T19:03:16.963Z"],
 [7507,"recj9mSceDKJ5Oq2O","47de7780-e62d-441a-94a9-87cdc4e09243","65e9071a-d2fd-4898-88a4-111bf8a3bfb5","2026-12-27T16:54:00.004134+00:00","2026-12-27T16:54:00.065551+00:00","1","2026-10-20T18:55:11.181Z"],
 [7529,"reciiUT6FZVB47sfg","db7b5667-9349-4e4f-91e0-b33c67d7e410","65e9071a-d2fd-4898-88a4-111bf8a3bfb5","2026-12-27T16:54:00.00495+00:00","2026-12-27T16:54:00.066199+00:00","1","2026-10-20T18:50:02.115Z"],
 [7530,"recc1U2ZJ4d0LVhle","46cc75d3-5444-4c01-933a-5c910638a460","65e9071a-d2fd-4898-88a4-111bf8a3bfb5","2026-12-27T16:54:00.005769+00:00","2026-12-27T16:54:00.066762+00:00","1","2026-10-20T18:49:52.430Z"],
 [7912,"recv3JfhBb9LukoQo","fe18b28c-78ff-4452-a4f0-7ba006a005b3","aa4b857d-e588-46aa-97ba-77cdd3c25dff","2026-12-27T16:53:59.979846+00:00","2026-12-27T16:54:00.048836+00:00","1","2026-10-20T17:34:55.783Z"],
 [8009,"recpemfwly21PmFVc","1b61efbf-1a0a-4ad5-9862-b172ff1736a6","65e9071a-d2fd-4898-88a4-111bf8a3bfb5","2026-12-27T16:53:59.965951+00:00","2026-12-27T16:54:00.041246+00:00","1","2026-10-22T02:24:48.627Z"],
 [8087,"recKy13PhaUZ8dssf","eacb93c9-b951-43d5-8b38-00789012b5c5","65e9071a-d2fd-4898-88a4-111bf8a3bfb5","2026-12-27T16:53:59.970877+00:00","2026-12-27T16:54:00.043646+00:00","1","2026-10-22T02:29:58.568Z"],
 [8106,"reclZGA02mAaBkzu8","0e95b38b-1daa-4ae2-8012-df95495c8489","65e9071a-d2fd-4898-88a4-111bf8a3bfb5","2026-12-27T16:54:00.019573+00:00","2026-12-27T16:54:00.076718+00:00","1","2026-10-22T02:22:54.204Z"],
 [8119,"recCnLm792fIRznON","a8f9053f-8be4-47da-a5ea-ce382c82739e","65e9071a-d2fd-4898-88a4-111bf8a3bfb5","2026-12-27T16:54:00.000062+00:00","2026-12-27T16:54:00.062572+00:00","1","2026-10-22T02:22:47.336Z"],
 [8133,"recXdpNVNHfYf3BiJ","0840894c-863a-4e18-a7f0-883cb6df2dd4","65e9071a-d2fd-4898-88a4-111bf8a3bfb5","2026-12-27T16:53:59.984053+00:00","2026-12-27T16:54:00.051424+00:00","1","2026-10-22T02:29:45.029Z"],
 [8160,"rec9mfeyvDoFejuBB","b62bbdd6-8560-4ac9-b2ee-59bfad46d882","65e9071a-d2fd-4898-88a4-111bf8a3bfb5","2026-12-27T16:54:00.024515+00:00","2026-12-27T16:54:00.080225+00:00","1","2026-10-22T02:22:16.871Z"],
 [8196,"recMi2NlUJlIAnDS4","e8bcd627-5379-4d9f-925f-b59c52bc72e2","65e9071a-d2fd-4898-88a4-111bf8a3bfb5","2026-12-27T16:54:00.01066+00:00","2026-12-27T16:54:00.070229+00:00","1","2026-10-22T02:21:56.232Z"],
 [8228,"recQBMTYUdzDDrZv0","44b975dc-ad3b-4e25-8445-46966836455a","65e9071a-d2fd-4898-88a4-111bf8a3bfb5","2026-12-27T16:53:59.998628+00:00","2026-12-27T16:54:00.061433+00:00","1","2026-10-22T02:29:13.100Z"],
 [8247,"recsx8vFIdjRb3pu4","c3a3d98d-56ce-41ac-8ba3-51950c6f33fa","65e9071a-d2fd-4898-88a4-111bf8a3bfb5","2026-12-27T16:53:59.986886+00:00","2026-12-27T16:54:00.053286+00:00","1","2026-10-22T02:28:58.388Z"],
 [8365,"recVuec6OQOLPrlxh","ec199eda-1b95-44d5-bbcb-3e62dd6b4c31","65e9071a-d2fd-4898-88a4-111bf8a3bfb5","2026-12-27T16:53:59.967449+00:00","2026-12-27T16:54:00.041805+00:00","1","2026-10-22T02:19:08.524Z"],
 [8589,"reckGthCRoUcHb10p","6259cacc-a870-462e-ad8b-c913fc3f707c","65e9071a-d2fd-4898-88a4-111bf8a3bfb5","2026-12-27T16:53:59.995365+00:00","2026-12-27T16:54:00.059101+00:00","1","2026-10-22T19:57:40.523Z"],
 [8662,"recH4sg14DLwSoFXW","454d4ac0-0458-45b6-9ec5-a7e72333ee63","65e9071a-d2fd-4898-88a4-111bf8a3bfb5","2026-12-27T16:53:59.975959+00:00","2026-12-27T16:54:00.046536+00:00","1","2026-10-22T20:03:11.191Z"],
 [8694,"recHF8FxVFofJWlFe","e2f4ecdf-4cc0-46c7-b018-259b7d2fbafc","65e9071a-d2fd-4898-88a4-111bf8a3bfb5","2026-12-27T16:54:00.026389+00:00","2026-12-27T16:54:00.081378+00:00","1","2026-10-22T19:51:36.125Z"],
 [8837,"recJc24RV2WKlyLxt","3c335ad6-3639-47f5-859e-dae83fd0eba2","63c2e81b-0cd1-423d-a033-11366e69bdee","2026-12-27T16:54:00.003366+00:00","2026-12-27T16:54:00.064869+00:00","1","2026-10-23T06:26:01.629Z"],
 [8845,"recEDfrahyfUZVQaM","459e096b-54cd-4eac-86bc-aa8b9777e9c2","63c2e81b-0cd1-423d-a033-11366e69bdee","2026-12-27T16:54:00.006492+00:00","2026-12-27T16:54:00.067339+00:00","1","2026-10-23T06:25:57.471Z"],
 [8983,"recz9AdgJnFl6BZp0","1a5f943e-6e65-43a1-bd32-87f1ea374e3d","3d0d5221-9e53-4513-972c-67b70963a97d","2026-12-27T16:53:59.994618+00:00","2026-12-27T16:54:00.058527+00:00","1","2026-10-23T19:15:48.671Z"],
 [8996,"recWMWmpyXu4olUvf","11fcc68a-365e-49fb-ba7d-194abf22f10d","3d0d5221-9e53-4513-972c-67b70963a97d","2026-12-27T16:53:59.94468+00:00","2026-12-27T16:54:00.031212+00:00","1","2026-10-23T21:19:02.350Z"],
 [9008,"recKpXiYfxGWBk7vP","f5f266e9-939c-45f8-9371-75ec0516f28b","3d0d5221-9e53-4513-972c-67b70963a97d","2026-12-27T16:54:00.001716+00:00","2026-12-27T16:54:00.06371+00:00","1","2026-10-23T19:16:40.111Z"],
 [9018,"recKag7kxA8sBidTm","2cdc0b24-1fd7-4ffa-b0e1-0af3328c13e6","63c2e81b-0cd1-423d-a033-11366e69bdee","2026-12-27T16:54:00.011309+00:00","2026-12-27T16:54:00.070787+00:00","1","2026-10-23T22:22:16.404Z"],
 [9034,"recYfvTNrSDGvo8qf","f9d8287e-6684-4cf2-b7f2-55f1c49745ef","63c2e81b-0cd1-423d-a033-11366e69bdee","2026-12-27T16:53:59.997062+00:00","2026-12-27T16:54:00.060266+00:00","1","2026-10-23T22:28:08.044Z"],
 [9046,"recZAneouIYkq1GwB","0e6c15b4-7e6a-4956-9f59-a6849de97a31","63c2e81b-0cd1-423d-a033-11366e69bdee","2026-12-27T16:53:59.987783+00:00","2026-12-27T16:54:00.053833+00:00","1","2026-10-23T22:27:30.465Z"],
 [9057,"recq4BMyqAJmG0vO8","d7178826-7bce-4a25-b892-8e88a13ea383","63c2e81b-0cd1-423d-a033-11366e69bdee","2026-12-27T16:53:59.973937+00:00","2026-12-27T16:54:00.045391+00:00","1","2026-10-23T22:21:03.975Z"],
 [9063,"recY8aH4LhBA4cRcI","50c03fd4-8251-425f-934f-17457d6822a5","63c2e81b-0cd1-423d-a033-11366e69bdee","2026-12-27T16:54:00.017827+00:00","2026-12-27T16:54:00.075477+00:00","1","2026-10-23T22:26:55.089Z"],
 [9075,"recUGloToJ9Op3Nbb","0879d7ad-ad6c-4767-84e3-cd55b090b228","3d0d5221-9e53-4513-972c-67b70963a97d","2026-12-27T16:53:59.95588+00:00","2026-12-27T16:54:00.035861+00:00","1","2026-10-23T21:19:31.136Z"],
 [9117,"recLIO8ykZpiokH3b","3bb6e3da-1af2-4731-827a-9dda47864372","63c2e81b-0cd1-423d-a033-11366e69bdee","2026-12-27T16:54:00.014759+00:00","2026-12-27T16:54:00.073185+00:00","1","2026-10-23T22:20:15.270Z"],
 [9121,"recAFlb8zEKKNFrhs","66eb3101-9053-42dc-adcb-3119d6a0bbbf","63c2e81b-0cd1-423d-a033-11366e69bdee","2026-12-27T16:53:59.997809+00:00","2026-12-27T16:54:00.060841+00:00","1","2026-10-23T22:31:23.325Z"],
 [9136,"recJ9e3f7ex74EJhD","ad157bef-0fbd-474b-866d-6256498479cc","3d0d5221-9e53-4513-972c-67b70963a97d","2026-12-27T16:53:59.961514+00:00","2026-12-27T16:54:00.038913+00:00","1","2026-10-23T21:44:53.264Z"],
 [9146,"recq7s2ba2fOEezkK","46024f7f-eb8e-4ccc-b09f-6ba53cac68ac","63c2e81b-0cd1-423d-a033-11366e69bdee","2026-12-27T16:53:59.981073+00:00","2026-12-27T16:54:00.049437+00:00","1","2026-10-23T22:26:11.090Z"],
 [9156,"recSGxYO06qV3V0SU","a8dc28a4-9c8a-4a44-a535-61bdf3dbd65e","3d0d5221-9e53-4513-972c-67b70963a97d","2026-12-27T16:54:00.000931+00:00","2026-12-27T16:54:00.06315+00:00","1","2026-10-24T01:10:06.036Z"],
 [9191,"recTFPufCYqwe57f5","959b3c05-88f6-40d3-b1e9-1907a5ecca87","3d0d5221-9e53-4513-972c-67b70963a97d","2026-12-27T16:53:59.978781+00:00","2026-12-27T16:54:00.048254+00:00","1","2026-10-24T01:09:22.907Z"],
 [9195,"recWJze4elXoi71SR","69791004-dbaf-4001-b1bc-f5834752874d","3d0d5221-9e53-4513-972c-67b70963a97d","2026-12-27T16:53:59.991138+00:00","2026-12-27T16:54:00.056208+00:00","1","2026-10-24T01:09:56.107Z"],
 [9213,"recvJpSgwSZUgxChu","f80179ec-6ffd-40a1-88d2-b0a81b5a7e60","63c2e81b-0cd1-423d-a033-11366e69bdee","2026-12-27T16:53:59.988586+00:00","2026-12-27T16:54:00.054484+00:00","1","2026-10-24T18:35:42.051Z"],
 [9219,"recmjFun3wI53jDso","d9723289-b3e8-410f-81c0-77a6b1844aba","63c2e81b-0cd1-423d-a033-11366e69bdee","2026-12-27T16:53:59.999364+00:00","2026-12-27T16:54:00.061989+00:00","1","2026-10-24T18:34:44.588Z"],
 [9225,"recgZmedPf4aEgaGr","7bebcf35-a5ba-4a3a-a031-c74237aa71d1","63c2e81b-0cd1-423d-a033-11366e69bdee","2026-12-27T16:53:59.972935+00:00","2026-12-27T16:54:00.04481+00:00","1","2026-10-24T18:32:32.717Z"],
 [9297,"rec0M8CyqoL0N4Hv6","006715a1-9372-42e3-9910-b1e03070fa4c","3d0d5221-9e53-4513-972c-67b70963a97d","2026-12-27T16:54:00.016232+00:00","2026-12-27T16:54:00.074287+00:00","1","2026-10-24T18:22:09.835Z"],
 [9317,"recMRpjLf139gCBki","b2c575e2-72ee-48f7-b0ba-f4dfba5c5bef","3d0d5221-9e53-4513-972c-67b70963a97d","2026-12-27T16:53:59.971908+00:00","2026-12-27T16:54:00.044231+00:00","1","2026-10-24T18:27:54.446Z"],
 [9328,"rect94vaHqS84eUVI","ecbcf2d5-74cf-41fa-bbb3-95905d6e351b","63c2e81b-0cd1-423d-a033-11366e69bdee","2026-12-27T16:53:59.984946+00:00","2026-12-27T16:54:00.052002+00:00","1","2026-10-24T18:31:29.258Z"],
 [9338,"recuAG3W9VFmi0Gyp","a3dba2d1-f523-4e3e-8d27-0400c8e12b30","3d0d5221-9e53-4513-972c-67b70963a97d","2026-12-27T16:54:00.002534+00:00","2026-12-27T16:54:00.064286+00:00","1","2026-10-24T18:28:00.735Z"],
 [9361,"rec2ZcDwMiwS4NnUq","58e78d47-058a-4f6c-80dd-ba7e64c87955","3d0d5221-9e53-4513-972c-67b70963a97d","2026-12-27T16:54:00.020333+00:00","2026-12-27T16:54:00.077301+00:00","1","2026-10-30T06:34:27.286Z"],
 [9462,"recxltYShxHkA1VgD","5e841453-d649-4a69-91f0-0c0b66b91457","63c2e81b-0cd1-423d-a033-11366e69bdee","2026-12-27T16:54:00.023633+00:00","2026-12-27T16:54:00.079621+00:00","1","2026-10-31T08:19:35.179Z"],
 [9600,"recZ1X5QfeFZTot1F","ad1114a1-6fa6-472f-84c0-f4a322259722","3d0d5221-9e53-4513-972c-67b70963a97d","2026-12-27T16:54:00.015532+00:00","2026-12-27T16:54:00.073756+00:00","1","2026-11-01T05:26:31.767Z"],
 [9635,"recVNQzIo3W6O3AEN","41c183a7-2b47-49fd-a850-8396baf50ce6","3d0d5221-9e53-4513-972c-67b70963a97d","2026-12-27T16:53:59.969714+00:00","2026-12-27T16:54:00.043048+00:00","1","2026-11-01T03:31:10.825Z"],
 [9690,"recgHErHKmEkeOnvk","02d7d27b-b92f-4e77-a6ad-e099fa7b40f5","63c2e81b-0cd1-423d-a033-11366e69bdee","2026-12-27T16:54:00.025552+00:00","2026-12-27T16:54:00.080803+00:00","1","2026-11-01T16:25:00.176Z"],
 [10136,"recJenqawdOfM21JH","705d9978-b8de-4f01-afa3-f05b31039a6b","3d0d5221-9e53-4513-972c-67b70963a97d","2026-12-27T16:54:00.022729+00:00","2026-12-27T16:54:00.079029+00:00","1","2026-11-09T06:19:44.887Z"],
 [10563,"recQDq1tVPCuZKHHT","b06e8dc1-f3a9-4d53-99e0-a623a3518849","63c2e81b-0cd1-423d-a033-11366e69bdee","2026-12-27T16:53:59.947784+00:00","2026-12-27T16:54:00.032122+00:00","1","2026-11-17T03:36:25.026Z"]
];
const records=Object.freeze(data.map(([number,id,uuid,profileUuid,holdSetAt,eventAt,dispatchCount,dispatchAt])=>
 Object.freeze({number,id,uuid,profileUuid,holdSetAt,eventAt,dispatchCount,dispatchAt})));
const byNumber=new Map(records.map(r=>[r.number,r]));
const byRecord=new Map(records.map(r=>[r.id,r]));
export const FACEBOOK_STORY_RETIREMENT_SCOPE=records;
export const auditedFacebookStoryRetirement=id=>byRecord.get(id)??null;
const utcFrac=v=>{const m=typeof v==="string"?/[T ]\d{2}:\d{2}:\d{2}(?:\.(\d{1,6}))?(?:Z|\+00(?::00)?)$/.exec(v):null;return m?(m[1]||"").padEnd(6,"0"):null;};
const sameStamp=(a,b)=>typeof a==="string"&&typeof b==="string"&&Number.isFinite(Date.parse(a))&&
 Date.parse(a)===Date.parse(b)&&utcFrac(a)!==null&&utcFrac(a)===utcFrac(b);
const absent=v=>v==null||v==="";
/** Current canonical exact authorization fence. The historical hold audit is
 * independent of the mutable notes; match the pinned hold generation and
 * original operation. No provider, database or R2 call; no lifecycle writes.
 */
export function verifyFacebookStoryOwnerRetirement(row,now=Date.now()){
 const p=byNumber.get(row?.output_number),b=row?.error_messages;
 if(!p||!Number.isFinite(now)||now<FACEBOOK_STORY_RETIREMENT_AUDITED_AT||
    row.airtable_record_id!==p.id||row.id!==p.uuid||row.content_profile_id!==p.profileUuid||
    row.platform!=="Facebook"||row.platform_output_type!=="Facebook Story"||
    row.output_status!=="Skipped"||row.review_status!=="Approved"||row.publish_status!=="Not Ready"||
    row.do_not_publish!==true||row.auto_publish_enabled!==false||row.publish_retry_eligible!==false||
    row.test_run_id!==null||row.publish_hold_source!=="owner_retired"||row.publish_hold_actor!=="joseph"||
    row.publish_hold_reason!==FACEBOOK_STORY_RETIREMENT_REASON||!sameStamp(row.publish_hold_set_at,p.holdSetAt)||
    row.publish_hold_released_at!==null||row.published_at!==null||
    !Object.hasOwn(row,"platform_post_url")||!absent(row.platform_post_url)||
    !b||typeof b!=="object"||Array.isArray(b)||
    !["Platform_Media_ID","Platform_Post_ID","Platform_Post_URL","Manual_Published_URL","Published_At",
      "Publish_Locked_By","Publish_Locked_At","Publish_Started_At"].every(k=>absent(b[k]))||
    b.Publish_Error_Stage!==stage||b.Studio_Publish_Dispatch_Note!==note||
    String(b.Studio_Publish_Dispatch_Count)!==p.dispatchCount||
    !sameStamp(b.Studio_Publish_Dispatch_At,p.dispatchAt)||
    !absent(b.Studio_FB_Story_Owner_Resend_20261224?.at)||
    b.Studio_Render_Review_Hold_Active===true||!absent(b.Factory_Review_Handoff_Safety_Hold_At))
  return null;
 return {kind:"owner_retired_facebook_story",number:p.number};
}

// #4874 exact independently audited retirement in the separate publication cohort.
// Unlike the 84 no-media Stories, this original operation has saved media AND post IDs.
// Owner's held event 2026-12-29T02:07:27.184212Z, no released event; not provider publication proof.
export const PUBLICATION_OWNER_RETIREMENT=Object.freeze({number:5317,id:"recO926Yqtl6Ohcjc",uuid:"149e369a-60c2-4f92-9d2b-4184d387cb3f",profileId:"recpNlNn6U6eq0M9r",profileUuid:"65e9071a-d2fd-4898-88a4-111bf8a3bfb5",holdSetAt:"2026-12-29T02:07:27.171207Z",eventAt:"2026-12-29T02:07:27.184212Z",auditedAt:Date.parse("2026-12-31T04:35:00Z")});
export function publicationOwnerRetirementCandidate(entry){const p=PUBLICATION_OWNER_RETIREMENT;return entry?.id===p.id&&entry.profileId===p.profileId&&entry.platform==="Facebook"&&entry.source==="factory_publication_reconciliation"&&entry.state==="verification_required";}
export function verifyPublicationOwnerRetirement(row,now){
 const p=PUBLICATION_OWNER_RETIREMENT,b=row?.error_messages;
 return Boolean(now>=p.auditedAt&&row?.output_number===p.number&&row.airtable_record_id===p.id&&row.id===p.uuid&&row.content_profile_id===p.profileUuid&&
  row.platform==="Facebook"&&row.platform_output_type==="Facebook Story"&&row.output_status==="Skipped"&&row.review_status==="Approved"&&row.publish_status==="Not Ready"&&
  row.do_not_publish===true&&row.auto_publish_enabled===false&&row.publish_retry_eligible===false&&row.test_run_id===null&&row.publish_hold_source==="owner"&&row.publish_hold_actor==="owner"&&
  row.publish_hold_reason==="Retired by owner 2026-12-28: already posted; no link was saved."&&sameStamp(row.publish_hold_set_at,p.holdSetAt)&&row.publish_hold_released_at===null&&row.published_at===null&&row.platform_post_url===null&&
  b&&b.Platform_Media_ID==="30107709262156511"&&b.Platform_Post_ID==="1805581141084409"&&b.Publish_Error_Stage==="FACEBOOK_STORY_RATE_LIMIT_368"&&
  b.Studio_Publish_Dispatch_Note==="past-due-hold: FB story live on Graph; desc_len 0 so not stamped Published"&&String(b.Studio_Publish_Dispatch_Count)==="2"&&sameStamp(b.Studio_Publish_Dispatch_At,"2026-11-14T21:42:12.883Z")&&
  ["Platform_Post_URL","Manual_Published_URL","Published_At","Publish_Locked_By","Publish_Locked_At","Publish_Started_At","Factory_Review_Handoff_Safety_Hold_At"].every(k=>absent(b[k]))&&
  absent(b.Studio_FB_Story_Owner_Resend_20261224?.at)&&b.Studio_Render_Review_Hold_Active!==true);
}
