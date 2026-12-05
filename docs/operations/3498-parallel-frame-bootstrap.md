# #3498 parallel private frame deployment

The existing public Frame Extractor at port 3334 is untouched. A separate
loopback-only instance at 127.0.0.1:3372 is staged from exact merged source
and validated with a real HTTP synthetic canary. It refuses URL delivery,
has no public frame route, and stores working copies in a separate root.
It reuses the existing Python environment without installing dependencies.
No routing switches automatically. A later Runner change may select it only
after exact health/capability verification, preserving existing fallback.
The startup-all and hourly companion start only an installed verified
instance and never stop an unknown listener. An existing mismatched install
is retained and requires an explicit upgrade strategy. The regular legacy
service is neither stopped nor replaced. The bootstrap is not a Remotion
deployment or historical cleanup authorization.
