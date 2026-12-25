/**
 * One-time owner move of the posts due during the Dec 24-27 2026 PC outage (#4874).
 *
 * The production PC went offline on Dec 24 at 20:51 UTC while the owner was away.
 * He asked for every unpublished post due between then and noon Eastern on Sunday
 * Dec 27 to be spread over the following week. Each entry below is one output and
 * its new time, planned against that account's existing calendar.
 *
 * This moves dates only. It adds no hold, pause, limit or standing rule, and
 * never calls a provider. Every move goes through the ordinary slot reservation,
 * and aligns the receipts that the publisher compares with the date. A post that
 * was sent, partly sent, failed or is being sent is left exactly as it is.
 *
 * Temporary: remove this file and its worker.js call once the move is complete.
 */
import { factorySupabaseApprovalRows } from "./factory-supabase-approval.mjs";
import { withOutputApprovalLock } from "./output-approval-lease.mjs";
import { runAtomicScheduleTransaction } from "./schedule-reservation-transaction.mjs";
import { studioSupabaseConfigured, studioWriteSource, supabaseRest } from "./supabase-pipeline-reads.mjs";

export const OUTAGE_MOVE_FROM = "2026-12-24T20:51:00.000Z";
export const OUTAGE_MOVE_CUTOFF = "2026-12-27T17:00:00.000Z";
export const OUTAGE_MOVE_EXPIRES = Date.parse("2026-12-27T14:00:00Z");
export const OUTAGE_MOVE_DIRECTIVE = "owner_directed_outage_move_20261224";
/** Its own key, so Studio's late-post recovery still works on these posts afterwards. */
export const OUTAGE_MOVE_RECEIPT = "Studio_Owner_Outage_Move_20261224";
/** The first few are checked before the rest follow. */
export const OUTAGE_MOVE_CANARY = 4;
export const OUTAGE_MOVE_CANARY_SETTLE_MS = 6 * 60 * 1000;
const IN_FLIGHT_BEFORE_MS = 3 * 60 * 1000;
const IN_FLIGHT_AFTER_MS = 20 * 60 * 1000;
const MIN_LEAD_MS = 60 * 60 * 1000;
const COLLISION_MS = 5 * 60 * 1000;

const PLAN_ROWS = Object.freeze([
  "reccSEaIONkQHPK3h 9708 2026-12-27T18:30Z",
  "recCHioM7EaGEkkJm 9694 2026-12-27T18:30Z",
  "recl5bKHX9uvcjgFX 7958 2026-12-27T18:30Z",
  "recPNusGmre91wFAa 8075 2026-12-27T18:30Z",
  "rec7invujg84UmvH9 11351 2026-12-27T18:45Z",
  "recbNBD0dSWcA3fuw 11352 2026-12-27T20:05Z",
  "rec0M0qJZqr7cIyDH 7346 2026-12-27T22:05Z",
  "rec5S7jOwkPq47fBr 7315 2026-12-27T22:05Z",
  "receLgbst5qRU8AN4 7350 2026-12-27T22:15Z",
  "recGNEUvcrptWfByz 7319 2026-12-27T22:15Z",
  "recz2beDnpHbjWORR 11382 2026-12-27T22:55Z",
  "rec8t04nzfj0uBpEi 9437 2026-12-28T00:15Z",
  "rec01yEzEbfSOIxM3 11286 2026-12-28T00:30Z",
  "recyxUmgDKAkujc5g 9888 2026-12-28T01:15Z",
  "recVPSzSeM041s8Lg 9655 2026-12-28T01:30Z",
  "recHbsQI6t0kU6a9U 9659 2026-12-28T01:40Z",
  "recB1EBNPlsSH2wic 11264 2026-12-28T01:50Z",
  "rectsExu0nUwLjunZ 10068 2026-12-28T03:00Z",
  "rec9v0cJlWq7kffvD 8581 2026-12-28T03:00Z",
  "recy2eaeVBYMGNpv0 7336 2026-12-28T03:15Z",
  "recn7y4VvUmOBYjv3 7335 2026-12-28T03:30Z",
  "reczyLBD0i3xf5L2c 9718 2026-12-28T04:00Z",
  "recXwcVINZJCDp01W 13465 2026-12-28T13:00Z",
  "recijKWbOpdax6DVG 13084 2026-12-28T13:30Z",
  "rec7wZihsP64WsoBR 14396 2026-12-28T13:30Z",
  "recgXn3GyWbliAsSo 11674 2026-12-28T13:30Z",
  "recGx3fKUCXbUNIKv 14365 2026-12-28T13:30Z",
  "rec6yHgXVAbxAXXw9 8763 2026-12-28T13:55Z",
  "rechAseVOKsKIGTX1 8767 2026-12-28T14:05Z",
  "recXi6QwvZTDjnWKr 11676 2026-12-28T14:30Z",
  "recoXHddc6uK1vt4j 13959 2026-12-28T14:30Z",
  "recCXkIO0i39tTUpt 9607 2026-12-28T16:00Z",
  "rec5NaHD0jojZiIFP 9612 2026-12-28T16:10Z",
  "recthcyp2pZAvrdV3 13862 2026-12-28T16:30Z",
  "recRypWQBAgi294kI 13711 2026-12-28T16:30Z",
  "recSdBD5AznwgIRNm 14171 2026-12-28T19:05Z",
  "recGkRSm9fzpn4yhq 8585 2026-12-28T19:05Z",
  "recAd2y6Zdu07EvZs 14364 2026-12-28T19:05Z",
  "reckGthCRoUcHb10p 8589 2026-12-28T19:15Z",
  "recCcprDzrn3QJote 9665 2026-12-28T20:05Z",
  "recrGxllLQg6jq10N 9667 2026-12-28T20:15Z",
  "recB3qlrCy9httYWp 13877 2026-12-28T22:05Z",
  "recnXyd9K04fqgkyH 13854 2026-12-28T22:05Z",
  "recKqfBLYlMzXy8Hp 13859 2026-12-28T22:15Z",
  "recWyuLOC3d7OQ31W 11358 2026-12-28T23:05Z",
  "recoBFWkXmIKCziDP 11802 2026-12-29T00:15Z",
  "recpFyEvEMCB37NoH 11629 2026-12-29T00:15Z",
  "recJZ4Zp7EkxviK7D 14049 2026-12-29T00:30Z",
  "recnAcnP6s88F8FKj 14051 2026-12-29T00:40Z",
  "rec61yxIMcrdtvuCw 11659 2026-12-29T01:15Z",
  "recUDrxEKDtADMYla 14413 2026-12-29T01:30Z",
  "recfgIkX9tXOtyJGs 13462 2026-12-29T02:00Z",
  "recNesDmfFPN77abc 14382 2026-12-29T03:00Z",
  "recybTpzWEQqgJvyY 13988 2026-12-29T03:00Z",
  "recHdgoli1jQcZFEe 7317 2026-12-29T03:15Z",
  "recKrIPA4FJKzhON6 7318 2026-12-29T03:15Z",
  "rec15aS2tYe6LITBK 14427 2026-12-29T04:00Z",
  "rechb0Tw0sbXCVXq4 9916 2026-12-29T12:05Z",
  "recc0veb06aQEJEY0 14274 2026-12-29T12:05Z",
  "recPtGJKhgEQZh14D 9918 2026-12-29T12:15Z",
  "recxWjZHvu1YceB9k 11680 2026-12-29T13:05Z",
  "recLIwenmFqqfW0Bi 10125 2026-12-29T13:30Z",
  "recWQCYRCuEjee1Ue 14023 2026-12-29T13:30Z",
  "recDZtV7r1NSFFLzq 8593 2026-12-29T13:30Z",
  "recJwxFMYaV6IlzoJ 13754 2026-12-29T13:30Z",
  "recbFjVJRtYuUGIQN 8563 2026-12-29T13:55Z",
  "recj4GrFaShO96cMb 8567 2026-12-29T14:05Z",
  "recluGiZeFsnmfjWx 13917 2026-12-29T14:30Z",
  "rec8EaNyRx0FQyf4G 7322 2026-12-29T15:05Z",
  "recSA4lnEB0NU4mke 7326 2026-12-29T15:15Z",
  "rec9ddjZqEo9gnZXG 9623 2026-12-29T16:00Z",
  "recbv6W1GhOube0o7 13036 2026-12-29T16:30Z",
  "recfc5QMw6Ra5zqVM 13037 2026-12-29T16:30Z",
  "recCmAqNVsKrqKix9 11384 2026-12-29T17:45Z",
  "recQ2rnE9PvpZUyzY 11359 2026-12-29T19:05Z",
  "rec9tprlcQiXzIFjh 8658 2026-12-29T19:05Z",
  "reckFi5S3Ynrxxggl 11341 2026-12-29T19:05Z",
  "recH4sg14DLwSoFXW 8662 2026-12-29T19:15Z",
  "recjz9Wb89jK3c9wV 9699 2026-12-29T20:05Z",
  "recSjCSKT4Nyy7o9T 9700 2026-12-29T20:15Z",
  "recFVEW7YM95KxZNo 13028 2026-12-29T22:05Z",
  "recTt6Wc9c0ESVTz1 12890 2026-12-29T22:05Z",
  "rectDwJflckBWzUmn 1467 2026-12-29T22:55Z",
  "recjr8YLVylEcY4cm 9795 2026-12-30T00:15Z",
  "recsctacEmvjXizOi 8415 2026-12-30T00:15Z",
  "recp6KQO7fJMvSzI2 11220 2026-12-30T00:30Z",
  "recSNWk80QFr0OtYS 9962 2026-12-30T01:15Z",
  "recdKQOFu9AOFPniT 11753 2026-12-30T01:30Z",
  "recbxzNy0xb7Jba2B 11756 2026-12-30T01:40Z",
  "recoOgQNSF4jvKWpj 14114 2026-12-30T01:50Z",
  "recbfyYR5Bsd1f7Hn 14390 2026-12-30T03:00Z",
  "recNdHQffRz0FPMmy 14373 2026-12-30T03:00Z",
  "recrTz8sbCSABpAZQ 7311 2026-12-30T03:15Z",
  "reczL2qWWeq0AUvbH 14409 2026-12-30T04:00Z",
  "recdO6F0E2rIsoUu6 11312 2026-12-30T12:05Z",
  "recQyM6WtxPB0sVKI 9946 2026-12-30T12:10Z",
  "reclCt4yPUBDhPR9Y 11316 2026-12-30T12:15Z",
  "recFOUT7SuI5nWqS7 9948 2026-12-30T12:20Z",
  "recCyU4JExNYoqksO 9706 2026-12-30T13:30Z",
  "recnC5VPWGQmdMMph 8013 2026-12-30T13:30Z",
  "recO926Yqtl6Ohcjc 5317 2026-12-30T13:55Z",
  "recpVnS0gkHcB4oVI 9838 2026-12-30T14:30Z",
  "recDckxewZhaTghCs 9970 2026-12-30T14:30Z",
  "rec80f9F5HT9TtBLa 7214 2026-12-30T15:05Z",
  "recYLPFiUO8YIFFFk 12863 2026-12-30T15:05Z",
  "recCz3RYgMCHNhUbA 11393 2026-12-30T15:10Z",
  "recic1BEeORh9jkcJ 7218 2026-12-30T15:15Z",
  "recEQZBUs59Eqevfj 13455 2026-12-30T16:00Z",
  "recjNWCUPuMRyyrMK 7323 2026-12-30T16:30Z",
  "recvQ3nic8IG3tmgK 7324 2026-12-30T16:30Z",
  "recjmCMu3D4IDfxoT 13474 2026-12-30T17:45Z",
  "recFbHqZjlk9djyXj 13991 2026-12-30T19:05Z",
  "recNcPJ2XnzJq7Zo2 1792 2026-12-30T19:05Z",
  "recgLHhzj6GETHT5r 11344 2026-12-30T20:05Z",
  "recjhiYhg1ECvZUHo 11203 2026-12-30T22:05Z",
  "recjqFCCxBroLyoQJ 11202 2026-12-30T22:05Z",
  "recmC0G9e7q96FLBX 11392 2026-12-30T22:55Z",
  "recyHn469ZN4goHBl 14007 2026-12-31T00:15Z",
  "recTfdea97SfWvKlq 13765 2026-12-31T00:15Z",
  "recYoGey60JkiD0Ft 13935 2026-12-31T01:15Z",
  "recQaCI1mZjL1oyWK 13919 2026-12-31T01:30Z",
  "recVyThpiPNK6xIg2 11372 2026-12-31T01:50Z",
  "rec6FqMLAezat8mNU 11376 2026-12-31T02:00Z",
  "recPa54XOpkvOA4IC 9640 2026-12-31T02:45Z",
  "recsZtFKg57eEXM2V 9642 2026-12-31T02:55Z",
  "recQj8J8SFy3o3HWk 10004 2026-12-31T03:00Z",
  "rec1XspPQMPs7UXyF 8640 2026-12-31T03:00Z",
  "recSFSOqlrqH9AM11 13898 2026-12-31T03:15Z",
  "rec59FljYfDM8C9MV 9713 2026-12-31T04:00Z",
  "recGA4Aer25GFCf8J 14135 2026-12-31T12:00Z",
  "recWAZYeW0AjXRzfU 11303 2026-12-31T12:05Z",
  "recwXNDjhCptBD8Qy 10114 2026-12-31T13:30Z",
  "recmaoaoCLAuoJyC0 9815 2026-12-31T13:30Z",
  "recKHrBX5NH4NJRB0 8691 2026-12-31T13:30Z",
  "recO4flRKu1rw4dFG 8081 2026-12-31T13:30Z",
  "recat5eT2ltcFFarL 8519 2026-12-31T13:55Z",
  "recTanG41aUDn5lVd 8520 2026-12-31T14:05Z",
  "recj7eO3z7ZnV8Pjg 9871 2026-12-31T14:30Z",
  "rec2tZMs9OrLeiDkt 9987 2026-12-31T14:30Z",
  "recaSb4KGUR6C5lDV 13111 2026-12-31T15:00Z",
  "receZlxBC1O1YfxaM 14217 2026-12-31T15:00Z",
  "recQ5cql8cdwp4HDw 6291 2026-12-31T15:00Z",
  "recsnaD0cpxlyGMZS 10806 2026-12-31T15:05Z",
  "reckLNglee6PH1ibD 13906 2026-12-31T16:00Z",
  "reczJOtkFz8xuNsRC 13868 2026-12-31T16:30Z",
  "recXmN0LkGTPqK2if 7312 2026-12-31T16:30Z",
  "reckMUvQnsvOj2KJn 5294 2026-12-31T17:45Z",
  "recdhHruzJ1MuTlXP 11320 2026-12-31T18:45Z",
  "recohtLXhGrURCrzU 8690 2026-12-31T19:05Z",
  "recDsR7NLlGr9FD2n 8078 2026-12-31T19:05Z",
  "recHF8FxVFofJWlFe 8694 2026-12-31T19:15Z",
  "recLoOBivsUxjNlEA 8082 2026-12-31T19:15Z",
  "recTvZQKbRrRYeTdq 9717 2026-12-31T20:05Z",
  "recwgWARoueYC1lqC 13436 2026-12-31T21:15Z",
  "rec0f7vI55F19XbIh 7334 2026-12-31T22:05Z",
  "recXvoAooGn9Izh57 7338 2026-12-31T22:15Z",
  "recHK1joeBbXFKHy4 9181 2026-12-31T22:55Z",
  "recSzsULepfF5Eddc 14004 2026-12-31T23:05Z",
  "rec1yvvkHETla8Fn3 9924 2027-01-01T00:15Z",
  "rec2hGh1Oiq0sPARw 7956 2027-01-01T00:15Z",
  "recmXcqqMMnoG1m1R 9754 2027-01-01T01:30Z",
  "recoj6E2T01CGr3YZ 9755 2027-01-01T01:40Z",
  "rec3M0uljpF1d2AHE 11054 2027-01-01T01:50Z",
  "reck0NbalhgObJVJA 7549 2027-01-01T02:15Z",
  "rec94m0uenDQTExll 10783 2027-01-01T02:20Z",
  "recE84ZyNdPCmytIw 7553 2027-01-01T02:25Z",
  "rechprM564AAWZrMn 10111 2027-01-01T03:00Z",
  "recsfAQFbFPQr5QCW 8764 2027-01-01T03:00Z",
  "recnVNcjSrLDXvJZ4 7215 2027-01-01T03:15Z",
  "recWDXy5L06k15pyz 7216 2027-01-01T03:15Z",
  "recxfHspo9ammnkDo 9735 2027-01-01T04:00Z",
  "rec2ExuxXyu1QQmC8 9981 2027-01-01T04:00Z",
  "recmlYVRhpvlq8u3x 9927 2027-01-01T12:05Z",
  "recu0vEp3DijqXCeG 2641 2027-01-01T12:05Z",
  "recVIih2z9vaeohCd 8223 2027-01-01T12:05Z",
  "recrkNi5OmRCwbae6 9929 2027-01-01T12:15Z",
  "recPObbPJ1TYiy3qs 8227 2027-01-01T12:15Z",
  "recWneBBYPgAZV0ve 1477 2027-01-01T13:05Z",
  "rec9G9vLfhrLnLuIQ 10246 2027-01-01T13:30Z",
  "reco7HI0yxknWN2cu 12802 2027-01-01T13:30Z",
  "recRtLv9mkwXdIqy2 8651 2027-01-01T13:30Z",
  "recaAOw7z7ESr5FWa 8155 2027-01-01T13:30Z",
  "rec67KnX39WE2FEAS 11336 2027-01-01T13:55Z",
  "recBOQEGqk0lgF4HF 11340 2027-01-01T14:05Z",
  "recjHsuIHkMJ3YLA5 10133 2027-01-01T14:30Z",
  "recq6Lo1ZODfwZ8PU 9902 2027-01-01T15:00Z",
  "recHd7s4zbIIkTIzW 11768 2027-01-01T15:00Z",
  "recUT0u5ljyzUYxEc 7953 2027-01-01T15:00Z",
  "recKG4F1rnnkbe1m1 7454 2027-01-01T15:05Z",
  "recwC5fL3GrkijkeX 9904 2027-01-01T15:10Z",
  "rec7ve4ggJoknlalo 7957 2027-01-01T15:10Z",
  "recwLnjFrQx3GA8KD 13871 2027-01-01T15:10Z",
  "recAWzzt92BoerW3x 7458 2027-01-01T15:15Z",
  "recJcHHbWKflcSL3x 9618 2027-01-01T16:00Z",
  "rec78fk7q7FMAkd0K 12945 2027-01-01T16:30Z",
  "recGum96TA8F8iP9d 12946 2027-01-01T16:30Z",
  "recBtyJbSzH0Bn4Xf 7681 2027-01-01T18:00Z",
  "recnsv3eCJ9fdc5BR 7685 2027-01-01T18:10Z",
  "recMH1LFHacAFJGkO 5453 2027-01-01T19:00Z",
  "recOZzINB72Zk1qzw 11385 2027-01-01T19:05Z",
  "rec9QBtII1D3mQize 11230 2027-01-01T19:05Z",
  "recQL7h8YthVqBcf0 9712 2027-01-01T20:05Z",
  "recrRDrbFv3RyitTc 9716 2027-01-01T20:15Z",
  "recFUcVoKYkPKjaQt 7309 2027-01-01T22:05Z",
  "rec3rRavQq2JacZsg 7313 2027-01-01T22:15Z",
  "rec48wtg0q2sIHthY 2647 2027-01-01T23:05Z",
  "recUXqXM0cdgaWbOB 9847 2027-01-01T23:55Z",
  "recKHZ2Z9R3zCridT 9877 2027-01-02T00:15Z",
  "recJyDu0EoiefJiWn 7989 2027-01-02T00:15Z",
  "rec7SFSPnn0YK3571 11617 2027-01-02T01:25Z",
  "recJLMi080Le0C5Qb 6554 2027-01-02T01:55Z",
  "recCpI9iXq7DvfcbT 14202 2027-01-02T02:00Z",
  "recNNebYv8r27GeQd 13064 2027-01-02T03:00Z",
  "rechZcmdJfybhNbF9 11670 2027-01-02T03:00Z",
  "recVd6KGRX1m7DFTb 7551 2027-01-02T03:15Z",
  "recScEUbTwEDJ9Xlr 11754 2027-01-02T04:00Z",
  "recYV4guPoftbrWpw 11643 2027-01-02T04:00Z",
  "recst2xmgbDxpy2ys 7538 2027-01-02T04:40Z",
  "reccJ99DNL84ECQ3m 7542 2027-01-02T04:50Z",
  "recoDpI1qOTGA38mw 9937 2027-01-02T12:05Z",
  "recN6hMfXgErFIZOF 1756 2027-01-02T12:05Z",
  "recfVMv6QIPsSI9U5 8153 2027-01-02T12:05Z",
  "recBADy9PSe6bdykA 9938 2027-01-02T12:15Z",
  "recJnOynPLXywSDsI 8156 2027-01-02T12:15Z",
  "recDKbYLWQB1c7e7M 9399 2027-01-02T13:00Z",
  "recRUaZKKmGvvDZii 13924 2027-01-02T13:05Z",
  "rec8oFkL0lp0GBNDJ 9605 2027-01-02T13:10Z",
  "recDHNdADPtyFmxFD 10239 2027-01-02T13:30Z",
  "recLlc9kkdnMf9fXO 9936 2027-01-02T13:30Z",
  "recjkhtwOg2mT9ZnS 8564 2027-01-02T13:30Z",
  "rec2No2kqCXg3aCjE 7984 2027-01-02T13:30Z",
  "recXWoK9gxNfpEPkN 11760 2027-01-02T14:30Z",
  "recsKVgZGGDPhHPWY 11685 2027-01-02T14:30Z",
  "rece8IoEF2nJFL6Nj 6200 2027-01-02T15:00Z",
  "recFnFxZCWE2hVSAx 12953 2027-01-02T15:00Z",
  "recqs15ffqAvC0bU7 11251 2027-01-02T15:00Z",
  "rec9dNkjjXVczL2cv 11370 2027-01-02T15:00Z",
  "rec62rO6WDaRz1pTp 13740 2027-01-02T15:05Z",
  "recyIJ8EX5ap5QAdv 9629 2027-01-02T16:00Z",
  "recX7b4t84HDhkuBe 9632 2027-01-02T16:10Z",
  "reczyEZg7LtA89fT1 7419 2027-01-02T16:30Z",
  "reczuXhCyJEYIDs4y 7558 2027-01-02T16:30Z",
  "rec202UKbWz0yJ4S4 2608 2027-01-02T17:50Z",
  "recoNJqU4fiNMiRrL 6542 2027-01-02T18:00Z",
  "recYc8l5KdVbbhIFj 9798 2027-01-02T19:05Z",
  "recmVh61awGfnoIDp 8070 2027-01-02T19:05Z",
  "recCq6dU794nQQwTq 9800 2027-01-02T19:15Z",
  "recPBfRVqI3vQHI1s 8076 2027-01-02T19:15Z",
  "rece3b0mN5VyiY1Gf 9967 2027-01-02T20:05Z",
  "rec5dsIzn42bG2kBO 13148 2027-01-02T20:45Z",
  "recO1BBQMEM8omhZW 9861 2027-01-02T22:55Z",
  "recZFcKm2tfyoxAN6 8779 2027-01-02T22:55Z",
  "rece6NU3kt04vmAJA 9863 2027-01-02T23:05Z",
  "recvPikp6deKKAOPO 6441 2027-01-02T23:05Z",
  "reccDnwL5zVDVqXxs 8786 2027-01-02T23:05Z",
  "recVhJWC1JWOSarQX 7983 2027-01-02T23:05Z",
  "recywhr094ctupRMB 7985 2027-01-02T23:15Z",
  "rec98GBOG9YAY2hAk 13826 2027-01-02T23:15Z",
  "recLzYh6rylP7ghEy 11334 2027-01-03T00:00Z",
  "recRwLXAqZZS8MeoJ 12787 2027-01-03T00:15Z",
  "reccDlX6SBfHe7lCQ 11671 2027-01-03T00:20Z",
  "recnup4VDHAkr4DQZ 11742 2027-01-03T01:25Z",
  "recOJgny8UynyQe2F 13134 2027-01-03T01:55Z",
  "rec46Fgd79BSKTOM2 9175 2027-01-03T02:00Z",
  "recUYljHVOD7bu3Ac 2801 2027-01-03T02:45Z",
  "recG10XI0V5IwZdFP 10178 2027-01-03T03:00Z",
  "rec84TdHpI96oJ6Kv 8659 2027-01-03T03:00Z",
  "recNWxhGF67iEBe57 12897 2027-01-03T03:15Z",
  "rec0Xn3LwNG0zjW32 13851 2027-01-03T03:15Z",
  "recf5y0996nYioWdZ 13630 2027-01-03T03:25Z",
  "recRL3pygHvZGT4mq 9842 2027-01-03T04:00Z",
  "recSIBE9mivzF8lhW 9993 2027-01-03T04:00Z",
  "recj7fTiMehGgtOb9 7550 2027-01-03T04:40Z",
  "recgiyeFsTmtZqVXu 7554 2027-01-03T04:50Z",
  "recxBuDRJcXrrXsor 14106 2027-01-03T12:05Z",
  "rec8vqKb9RRyHD1qK 14280 2027-01-03T12:05Z",
  "recfNpXDv5Uj23WCw 1828 2027-01-03T12:05Z",
  "rechq0lDKJuSxViNG 9837 2027-01-03T13:05Z",
  "rec00SlR9LBOLK75w 10137 2027-01-03T13:15Z",
  "recSepQQmo3lyAs9w 10193 2027-01-03T13:30Z",
  "recJucG8kO1oH9DqK 13977 2027-01-03T13:30Z",
  "recR2qrJgRwKHto35 8541 2027-01-03T13:30Z",
  "recYu9KBNBUIIKEDv 13719 2027-01-03T13:30Z",
  "reclU0i1ymzOo7lsb 9961 2027-01-03T14:30Z",
  "rec3qvFI8f22zl618 10051 2027-01-03T14:30Z",
  "rectoyZj0vI2Co8M7 13149 2027-01-03T15:00Z",
  "rech9OrTBqryw57Ow 12799 2027-01-03T15:00Z",
  "recBBqazmBUT6nmEq 13132 2027-01-03T15:00Z",
  "reciagjYnoBkB3XZK 7986 2027-01-03T15:00Z",
  "recnhxwN0kXznGBxe 7429 2027-01-03T15:05Z",
  "rec3wCosJg49afqDa 7511 2027-01-03T15:15Z",
  "recixAt1L11FMqKO6 13936 2027-01-03T16:00Z",
  "rec3aG1B9IXbV06Pg 13885 2027-01-03T16:30Z",
  "recShRHcNSsb5SZqq 8453 2027-01-03T16:30Z",
  "recIx7z77w5UCL10y 11780 2027-01-03T17:50Z",
  "reccjJzUXzKHJVb3V 7345 2027-01-03T18:00Z",
  "recJzW8HVq61uMIKK 7349 2027-01-03T18:10Z",
  "recVfee3ewJQgkI4P 9621 2027-01-03T18:50Z",
  "rec4uVz4TZybZUTJX 10005 2027-01-03T19:00Z",
  "reci82mzhXQVSd6bp 8765 2027-01-03T19:00Z",
  "recUUicTBMqs1YtDV 11377 2027-01-03T19:05Z",
  "recyvrRuaSydkY4fC 8349 2027-01-03T19:05Z",
  "recTZRWWrndzNe8fm 8352 2027-01-03T19:15Z",
  "rec7EssFI7hf9d3MM 7835 2027-01-03T20:05Z",
  "recIym9Ht3eQCUEu8 12877 2027-01-03T20:45Z",
  "recLWyxaOaPexXIAV 7183 2027-01-03T22:05Z",
  "recQSz28w8Jqq1mmL 7189 2027-01-03T22:15Z",
  "recKpAm28GIwl5jCQ 5599 2027-01-03T22:55Z",
  "rec1dY6hxC3Uv4CVJ 13979 2027-01-03T23:05Z",
  "recb8w8x9xnZSeSIp 7849 2027-01-03T23:05Z",
  "recB4mWc2OELdEXmQ 11690 2027-01-03T23:05Z",
  "recrd50bt8bMNvqFB 7455 2027-01-03T23:15Z",
  "recqYmUPlN2sR35ph 7459 2027-01-03T23:25Z",
  "recNF0Y0G0Kw8hAw9 9627 2027-01-03T23:55Z",
  "recC4p3WVn7eeWHEg 10069 2027-01-04T00:15Z",
  "rec69k3unJzAeC6wW 8782 2027-01-04T00:15Z",
  "reci9Wv5saieGBhsw 9832 2027-01-04T01:25Z",
  "rec7tJ0ZXCsxTYxVJ 10138 2027-01-04T01:35Z",
  "recT0Jscy8u4PgWgp 8638 2027-01-04T01:50Z",
  "recq9ttSSkYzWrZ9I 7418 2027-01-04T01:55Z",
  "rec1AHqWsQzLS80wo 9878 2027-01-04T02:00Z",
  "recvEyzU2r46zsWBM 13495 2027-01-04T02:00Z",
  "recne8wu27HXw1N8u 8644 2027-01-04T02:00Z",
  "rec0jKI1rHNMraNAa 7422 2027-01-04T02:05Z",
  "recY2vkH7OD923ObJ 9879 2027-01-04T02:10Z",
  "recRrry9GOb6k0PF3 13449 2027-01-04T02:40Z",
  "recbWHS7HVAjKn6Uc 13112 2027-01-04T03:00Z",
  "recPV8awGh7fDlk8c 11651 2027-01-04T03:00Z",
  "recuGfBVUjrLgMhFM 7533 2027-01-04T03:15Z",
  "recSTpbT4U5rEWr7Y 8436 2027-01-04T03:15Z",
  "recQfW22nHAUnCDca 9887 2027-01-04T04:00Z",
  "recMCC2KUbp5AUDRS 13964 2027-01-04T04:00Z",
  "recszP9KPZJIE3zx3 10726 2027-01-04T04:40Z",
  "recu8ikV6UDWoPQdZ 13625 2027-01-04T04:45Z",
]);
export const OUTAGE_MOVE_PLAN = Object.freeze(Object.fromEntries(PLAN_ROWS.map((entry) => {
  const [id, number, at] = entry.split(" ");
  return [id, Object.freeze({ number: Number(number), at: new Date(at).toISOString() })];
})));

const enc = encodeURIComponent;
const ms = (value) => Date.parse(String(value || ""));
const text = (value) => (value == null ? "" : String(value).trim());
const bagOf = (row) => (row?.error_messages && typeof row.error_messages === "object" && !Array.isArray(row.error_messages)
  ? row.error_messages : {});
const REMOTES = ["Platform_Post_ID", "Platform_Media_ID", "YouTube_Video_ID", "YouTube_Upload_Job_ID",
  "IG_Story_Container_ID", "IG_Story_Post_ID", "Instagram_Reel_Container_ID", "IG_Carousel_Parent_Container_ID",
  "IG_Carousel_Published_Media_ID", "TikTok_Draft_Publish_ID", "TikTok_Draft_Email_Sent_At", "FB_Slideshow_Meta_Video_ID",
  "FB_Photo_IDs_JSON"];
const ERRORS = ["Publish_Error_Stage", "Publish_Error_Message", "Publish_Locked_By", "IG_Story_Locked_By"];
/** Notes written while waiting for a date, or when the offline PC could not be reached to prepare a TikTok
 * (HTTP 530: nothing ran). Anything else may describe a real send. */
const WAITING_NOTE = /^(?:held until \d{4}-\d{2}-\d{2}T[\d:.]+Z|predue-weed: arm Ready to Publish \(\w+\)|past-due-create:tiktok_ttd0:fail:Python TTD0 returned HTTP 530)$/i;

/** Null when the post is approved, unsent and safe to move. */
export function outageMoveBlock(row, nowMs = Date.now()) {
  const plan = OUTAGE_MOVE_PLAN[row?.airtable_record_id];
  if (!plan || row.output_number !== plan.number || row.test_run_id || !row.updated_at) return "identity";
  const due = ms(row.scheduled_post_date);
  if (!(due >= ms(OUTAGE_MOVE_FROM) && due < ms(OUTAGE_MOVE_CUTOFF))) return "not_in_window";
  if (row.published_at || row.platform_post_url) return "sent";
  if (row.output_status !== "Approved for Publishing" || row.review_status !== "Approved"
    || row.do_not_publish === true || row.publish_method !== "Automated") return "not_approved";
  if (!["Ready to Schedule", "Ready to Publish"].includes(row.publish_status)) return "in_progress";
  const bag = bagOf(row);
  const response = row.platform_publish_response;
  if ((response && typeof response === "object" && Object.keys(response).length)
    || REMOTES.some((name) => !["", "[]", "{}"].includes(text(bag[name])))) return "partly_sent";
  if (ERRORS.some((name) => text(bag[name]))) return "saved_error";
  // Leave a post alone while its own time is arriving; look again afterwards.
  if (nowMs > due - IN_FLIGHT_BEFORE_MS && nowMs < due + IN_FLIGHT_AFTER_MS) return "due_now";
  if (!(ms(plan.at) > nowMs + MIN_LEAD_MS)) return "new_time_passed";
  return null;
}

/** An approval-time "waiting" stamp, not a send. Studio clears the same stamp when a post is late. */
export function waitingStampOnly(row) {
  const bag = bagOf(row);
  const count = Number(bag.Studio_Publish_Dispatch_Count || 0);
  const at = text(bag.Studio_Publish_Dispatch_At);
  const note = text(bag.Studio_Publish_Dispatch_Note);
  return Number(bag.Publish_Attempt_Count || 0) === 0 && (count === 0 || count === 1)
    && (!at || ms(at) < ms(row.scheduled_post_date) - 15 * 60 * 1000) && (!note || WAITING_NOTE.test(note));
}

/** The exact row change for one move. */
export function outageMovePatch(entry, nowMs = Date.now()) {
  const { row, profileId, profileTimeZone } = entry;
  const at = OUTAGE_MOVE_PLAN[row.airtable_record_id].at;
  const bag = bagOf(row);
  const factory = bag.SM_Factory_Supabase_Approval_Receipt;
  const clear = waitingStampOnly(row);
  return {
    scheduled_post_date: at,
    studio_scheduled_at: at,
    ...(row.platform === "YouTube" ? { youtube_scheduled_publish_at: at } : {}),
    publish_status: "Ready to Schedule",
    updated_at: new Date(nowMs).toISOString(),
    error_messages: {
      ...bag,
      [OUTAGE_MOVE_RECEIPT]: {
        version: "owner-outage-move-v1", owner_directive: OUTAGE_MOVE_DIRECTIVE,
        output_record_id: row.airtable_record_id, output_number: row.output_number, profile_record_id: profileId,
        platform: row.platform, output_type: row.platform_output_type, content_item_id: row.content_item_airtable_id || null,
        original_scheduled_at: new Date(ms(row.scheduled_post_date)).toISOString(), scheduled_for: at,
        time_zone: profileTimeZone, planned_at: new Date(nowMs).toISOString(),
        ...(clear ? { cleared_waiting_stamp: { count: bag.Studio_Publish_Dispatch_Count ?? null,
          at: bag.Studio_Publish_Dispatch_At ?? null, note: bag.Studio_Publish_Dispatch_Note ?? null } } : {}),
      },
      ...(factory && typeof factory === "object"
        ? { SM_Factory_Supabase_Approval_Receipt: { ...factory, scheduled_for: at, scheduled_timezone: profileTimeZone } } : {}),
      ...(clear ? { Studio_Publish_Dispatch_Note: "", Studio_Publish_Dispatch_Count: 0, Studio_Publish_Dispatch_At: "" } : {}),
    },
  };
}

async function moveOne(env, id, { nowMs, rest, read, atomic }) {
  return withOutputApprovalLock(env.STUDIO_MEDIA, id, async () => {
    const entry = await read(id);
    const row = entry?.row;
    const blocked = outageMoveBlock(row, nowMs);
    if (blocked) return blocked;
    // A publish fence means a first send may have started.
    if (ms(row.scheduled_post_date) <= nowMs
      && await env.STUDIO_MEDIA.head(`studio/state/initial-publish-fence/v1/${id}.json`)) return "send_started";
    const at = OUTAGE_MOVE_PLAN[id].at;
    const near = await rest(env, `platform_outputs?content_profile_id=eq.${enc(entry.profileUuid)}&platform=eq.${enc(row.platform)}`
      + `&scheduled_post_date=gt.${enc(new Date(ms(at) - COLLISION_MS).toISOString())}`
      + `&scheduled_post_date=lt.${enc(new Date(ms(at) + COLLISION_MS).toISOString())}`
      + `&airtable_record_id=neq.${id}&output_status=not.in.(Cancelled,Skipped)&select=airtable_record_id&limit=1`);
    if (!Array.isArray(near)) throw new Error("outage_move_calendar_unverified");
    if (near.length) return "slot_taken";
    const patch = outageMovePatch(entry, nowMs);
    const result = await atomic(env, {
      content_profile_id: entry.profileId, platform: row.platform, output_type: row.platform_output_type,
      platform_output_record_id: id, content_item_id: row.content_item_airtable_id || null,
      operation_id: `outage-move-20261224:${id}`,
    }, {
      legacy() { throw new Error("outage_move_requires_slot_reservation"); },
      async plan({ occupied_reservations: held = [] }) {
        if (held.some((other) => other?.platform_output_record_id !== id
          && Math.abs(ms(other?.scheduled_iso) - ms(at)) < COLLISION_MS)) throw new Error("outage_move_slot_reserved");
        return { action: "move", previousIso: new Date(ms(row.scheduled_post_date)).toISOString(), selectedIso: at };
      },
      async write(_plan, { signal } = {}) {
        const saved = await rest(env, `platform_outputs?airtable_record_id=eq.${id}&updated_at=eq.${enc(row.updated_at)}`
          + `&scheduled_post_date=eq.${enc(row.scheduled_post_date)}&published_at=is.null&platform_post_url=is.null`
          + "&output_status=eq.Approved%20for%20Publishing&select=airtable_record_id", {
          method: "PATCH", signal, headers: { Prefer: "return=representation" }, body: patch,
        });
        if (!Array.isArray(saved) || saved.length !== 1) throw new Error("outage_move_changed_during_write");
        return saved[0];
      },
      async verify() {
        const [saved] = await rest(env, `platform_outputs?airtable_record_id=eq.${id}`
          + "&select=scheduled_post_date,studio_scheduled_at,youtube_scheduled_publish_at,published_at"
          + `,receipt:error_messages->${OUTAGE_MOVE_RECEIPT}->>scheduled_for&limit=1`) || [];
        const times = [saved?.scheduled_post_date, saved?.studio_scheduled_at, saved?.receipt,
          ...(row.platform === "YouTube" ? [saved?.youtube_scheduled_publish_at] : [])];
        // The authority compares this date with the reserved one.
        if (saved?.published_at || times.some((value) => ms(value) !== ms(at))) throw new Error("outage_move_readback");
        return at;
      },
    });
    return result?.already_committed ? "already_reserved" : "moved";
  });
}

/** Moves at most one post per account and platform each minute. */
export async function applyOwnerOutageMove(env, {
  nowMs = Date.now(), rest = supabaseRest, atomic = runAtomicScheduleTransaction,
  read = async (id) => (await factorySupabaseApprovalRows(env, [id])).get(id),
} = {}) {
  if (env?.STUDIO_OWNER_OUTAGE_MOVE === "false" || nowMs >= OUTAGE_MOVE_EXPIRES
    || !env?.STUDIO_MEDIA || studioWriteSource(env) !== "supabase" || !studioSupabaseConfigured(env)) return [];
  // One indexed read of small columns; empty once everything has moved.
  const pending = await rest(env, `platform_outputs?scheduled_post_date=gte.${enc(OUTAGE_MOVE_FROM)}`
    + `&scheduled_post_date=lt.${enc(OUTAGE_MOVE_CUTOFF)}&output_status=eq.Approved%20for%20Publishing&published_at=is.null`
    + "&publish_status=in.(Ready%20to%20Schedule,Ready%20to%20Publish)"
    + "&select=airtable_record_id,content_profile_id,platform,scheduled_post_date&order=scheduled_post_date.asc&limit=400");
  if (!Array.isArray(pending)) throw new Error("outage_move_read_unavailable");
  const waiting = pending.filter((row) => OUTAGE_MOVE_PLAN[row.airtable_record_id]);
  if (!waiting.length) return [];
  const moved = await rest(env, `platform_outputs?scheduled_post_date=gte.${enc(OUTAGE_MOVE_CUTOFF)}`
    + `&error_messages->${OUTAGE_MOVE_RECEIPT}->>owner_directive=eq.${OUTAGE_MOVE_DIRECTIVE}`
    + `&select=planned_at:error_messages->${OUTAGE_MOVE_RECEIPT}->>planned_at`
    + `&scheduled_post_date=lt.2027-01-05T00:00:00Z&order=scheduled_post_date.asc&limit=${OUTAGE_MOVE_CANARY}`);
  if (!Array.isArray(moved)) throw new Error("outage_move_read_unavailable");
  const settled = moved.length >= OUTAGE_MOVE_CANARY
    && moved.every((row) => nowMs - ms(row.planned_at) >= OUTAGE_MOVE_CANARY_SETTLE_MS);
  if (!settled && moved.length >= OUTAGE_MOVE_CANARY) return [];
  // Skip posts whose time is arriving, then take the next post in each lane.
  // Which one rotates by minute through the whole lane, so posts that cannot move
  // (for example several started sends in a row) never block the ones behind them.
  const lanes = new Map();
  for (const row of waiting) {
    const due = ms(row.scheduled_post_date);
    if (nowMs > due - IN_FLIGHT_BEFORE_MS && nowMs < due + IN_FLIGHT_AFTER_MS) continue;
    const key = `${row.content_profile_id}:${row.platform}`;
    lanes.set(key, [...(lanes.get(key) || []), row.airtable_record_id]);
  }
  const minute = Math.floor(nowMs / 60000);
  let picks = [...lanes.values()].map((ids) => ids[minute % ids.length]);
  if (!settled) picks = picks.slice(0, OUTAGE_MOVE_CANARY - moved.length);
  return Promise.all(picks.map(async (id) => {
    try {
      return { id, number: OUTAGE_MOVE_PLAN[id].number, outcome: await moveOne(env, id, { nowMs, rest, read, atomic }) };
    } catch (error) {
      return { id, number: OUTAGE_MOVE_PLAN[id].number, outcome: "error", error: String(error?.message || error).slice(0, 160) };
    }
  }));
}
