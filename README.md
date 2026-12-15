# Q-Day Pipeline

A digital twin that designs, attacks and stress-tests a quantum-safe control network for a 700 km heated crude pipeline, before anyone touches the real one.

Team Q-Day: Pranav Sarode, Abhi Abothula, Priyanka. Quantum Learn-a-thon 2026, final round, 15 December 2026.

**Output type: simulation.** No quantum hardware and no optics. Every quantum and network number comes from a seeded engine that runs in the browser, cross-checked against Qiskit circuits on the Aer simulator. Two inputs are real measured data: the Barmer air temperature in Desert drift (Open-Meteo) and the Viramgam hydraulic readings in the console (a test rig, UCI dataset, Helwig, Pignanelli and Schütze 2015, replayed). Illustrative scenario built from public facts; no claim of operator involvement.

Live: https://q-day-pipeline.pages.dev · Use ← and → to move between pages.

## What is inside

| Part | What it does |
|---|---|
| Overview | The problem, live stats, and a card for every page. |
| Journey | Six guided steps: forge "heating off" under RSA/ECC and watch the crude set; defend with hybrid QKD + ML-KEM-768; Eve taps a span; a fake controller is caught by its QPUF; a real pump fault gets a sealed command. Every verdict comes from the engine. |
| Play | Three BB84 games: measure a photon, call abort or accept on real runs, and try to be Eve (impossible on a healthy QRNG; a biased QRNG with no per-basis check lets the heist through). Badges and a CSV of player moves for user testing. |
| 3D twin | three.js scene of the line: heated pipe, nodes, key pools, photons on every span, Eve's beacon and hacked-node rings, all following the live simulation. |
| Twin map | Barmer to Salaya: 8 nodes, 7 fibre spans (BB84, E91 on the unmanned desert span) and a B92 branch line. Spans are coloured by live QBER; tap a span, hack a node, bias the QRNG. |
| SCADA console | Heating, pump and valve commands sealed with AES-256-GCM under a hybrid key, HKDF(QKD key, ML-KEM-768 secret). Tampered, replayed and forged commands are rejected. A tapped span falls back to ML-KEM instead of stopping the line. |
| Lab 01 BB84 | Bits, bases, photons, sifting, public sample, QBER overall and per basis, privacy amplification. |
| Lab 02 Eve and QBER | Errors tagged by cause (noise or Eve); a seeded study of noise 0-20% against Eve 0/25/50/100% with mean and standard deviation; CSV and config export. |
| Lab 02b Desert drift | Real hourly Barmer air temperature (Open-Meteo) drives the fibre's polarisation drift: slow noise against Eve's sudden step. |
| Lab 03 B92 | Two-state protocol, conclusive results, comparison with BB84. |
| Lab 04 E91 | Entangled pairs, key from matching angles, CHSH S as the alarm. |
| Lab 05 QRNG | Default source: a Qiskit CCNOT circuit (H on three qubits, Toffoli, measure), 1,050,000 bits on Qiskit Aer. Three NIST SP 800-22 tests, two SP 800-90B health tests and a pair test; von Neumann and Toeplitz extractors. |
| Lab 06 Relay | Trusted-node key relay, one-time pad per span, what a hacked node sees. |
| Lab 07 QPUF | Is this really the Viramgam controller? A QPUF model on Qiskit Aer (4 qubits, secret angles, noise model): the genuine controller scores about 0.997, fake controllers 0.915 to 0.938, threshold 0.960. A fake controller has a clean QBER, so only the QPUF catches it; commands to it are blocked. |
| Method | Our engine against Qiskit Aer side by side, every reference value re-measured in the browser (seed 42), versions, assumptions, sources. |
| Trench | A cutaway of the buried line: steel pipe, foam insulation, heat tube, warning tape and the fibre duct with photons. |

## Run it

```
npm install
npm test        # engine tests against the reference values
npm run dev     # local site
npm run build   # type-check and production build into dist/
```

## Qiskit cross-check

```
pip install qiskit qiskit-aer
python qiskit/qiskit_crosscheck.py
```

Runs the protocols as real Qiskit circuits on the Aer simulator (Qiskit 2.6.3, Qiskit Aer 0.18.4, ideal, seed 42): BB84 with Eve's
mid-circuit measurement, the E91 Bell pair with polariser angles as Ry rotations, and a CCNOT (Toffoli) QRNG (H on three qubits,
CCNOT, measure all three; 1,050,000 bits in `qiskit/qrng_ccnot_bits.txt`). Results: `public/data/qiskit_results.json`, shown on the
site's Method page next to the browser engine. Simulator output, not quantum hardware.

## QPUF model

```
python qiskit/qpuf_crps.py
```

Each controller is a 4-qubit circuit with secret Ry/Rz angles and a CX ring; the same depolarising (1% / 2%) and readout (2%) noise applies to every device. Challenges are 8 bits drawn from the CCNOT QRNG bits. Enrolment: 16 challenges at 4,096 shots; verification: 1,024 shots with a fresh seed; score: mean Bhattacharyya coefficient. Output: `public/data/qpuf_crps.json`. Physical unclonability is not established: in simulation anyone who knows the angles can clone the device.

## Models and assumptions

- Ideal single photons; Malus's law (the Born rule for polarisation) decides every measurement. No decoy states.
- Depolarising noise p gives QBER p/2; polarisation drift d gives sin^2 d.
- Eve: intercept-resend on a chosen fraction of photons.
- Abort rules: BB84 above 11% (overall or in either basis), B92 above 5%, E91 when CHSH S is 2.5 or less.
- Error correction ideal; asymptotic secret fraction; Toeplitz hashing for privacy amplification.
- Classical channel assumed authenticated. Trusted nodes trusted except in the hacked-node drill.
- ML-KEM-768 is the team's FIPS 203 implementation from Round 1.
- Pipeline physics (heating zone cooling, Joukowsky surge) and node distances are illustrative.

## Sources for the scenario

- Mangala Development Pipeline, about 705 km, continuously heated and insulated: cairnindia.com
- Route: Viramgam pump station about 330 km from the field, Salaya terminal 261 km further: domain-b.com (L&T contract, 2008)
- 36 above-ground installations: outlookbusiness.com
- QKD key refresh every 120 s with AES-256-GCM: JPMorgan Chase, arXiv 2405.04415
- NSA position on QKD (trusted relays, denial of service): nsa.gov
- About 11,000 km of fibre along GAIL's pipelines: gailonline.com