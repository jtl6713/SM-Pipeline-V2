// Versioned advisory policy; unlisted and Critical cases remain required.
export const QA_ADVISORY_IDS=Object.freeze(["QA-INS-001","QA-INS-002","QA-MUSIC-001","QA-PIPE-002","QA-REG-001","QA-RUN-003","QA-RUN-004","QA-GATE-002"]);
const allowed=new Set(QA_ADVISORY_IDS);
export function isQaAdvisory(test){return !!test && test.severity!=="Critical" && test.releaseGate==="advisory" && allowed.has(test.id);}
export function requiredQaCases(tests){return tests.filter(test=>test.enabled!==false&&!isQaAdvisory(test));}
export function advisoryQaCases(tests){return tests.filter(test=>test.enabled!==false&&isQaAdvisory(test));}
export function qaAdvisoryResults(tests,latest,statusOf){return advisoryQaCases(tests).map(test=>({testId:test.id,status:statusOf(latest.get(test.id))||"Not run",reason:test.advisoryReason||"Non-blocking observation"}));}
