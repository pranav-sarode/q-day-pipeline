"""
Q-Day Pipeline: Qiskit Aer cross-check of the browser engine.

Runs real Qiskit circuits on the Aer simulator (ideal, seeded) for:
  1. QRNG: one qubit, Hadamard, measure; 20,000 shots kept one by one (memory=True).
  2. BB84: Alice prepares |0>,|1>,|+>,|-> ; Eve (optional) measures in a random basis mid-circuit, which leaves
     exactly the state she would resend; Bob measures in a random basis. Photons are grouped by
     (bit, Alice basis, Eve basis, Bob basis) and each group runs with that many shots.
  3. E91: the Bell pair |Phi+> = (|HH> + |VV>)/sqrt2; polariser angles become Ry(-2*theta) before a Z measurement.
     CHSH S from Alice {0, 45} and Bob {22.5, 67.5}; with Eve measuring Bob's photon in a random basis first.

Writes public/data/qiskit_results.json. Run:  python qiskit/qiskit_crosscheck.py
Simulation on Qiskit Aer, not quantum hardware.
"""
import json
import math
import os
from datetime import date

import numpy as np
import qiskit
import qiskit_aer
from qiskit import ClassicalRegister, QuantumCircuit, QuantumRegister
from qiskit_aer import AerSimulator

SEED = 42
sim = AerSimulator(seed_simulator=SEED)
rng = np.random.default_rng(SEED)


def run(circuits, shots_list):
    out = []
    for qc, shots in zip(circuits, shots_list):
        out.append(sim.run(qc, shots=int(shots), seed_simulator=SEED + len(out)).result().get_counts())
    return out


# 1. QRNG: the CCNOT circuit -----------------------------------------------------------------------
# Three qubits in superposition (H on each), a CCNOT (Toffoli, controls q0 q1, target q2), measure all three.
# The Hadamards make the randomness; the Toffoli permutes basis states, so all 8 outcomes stay equally likely:
# 3 uniform bits per shot. 350,000 shots = 1,050,000 bits (the overlapping-template test needs at least 1,028,016), kept one by one (memory=True).
q = QuantumCircuit(3, 3)
q.h([0, 1, 2])
q.ccx(0, 1, 2)
q.measure([0, 1, 2], [0, 1, 2])
mem = sim.run(q, shots=350000, memory=True, seed_simulator=SEED).result().get_memory()
bits = ''.join(mem)
with open(os.path.join(os.path.dirname(__file__), 'qrng_ccnot_bits.txt'), 'w') as f:
    f.write(bits)
qrng = {'circuit': 'H on q0, q1, q2; CCNOT(q0, q1 -> q2); measure all three', 'shots': 350000, 'bits_total': len(bits),
        'ones': bits.count('1') / len(bits), 'bits': bits[:20000]}


# 2. BB84 ------------------------------------------------------------------------------------------
def bb84(n, eve):
    a_bit = rng.integers(0, 2, n)
    a_basis = rng.integers(0, 2, n)
    b_basis = rng.integers(0, 2, n)
    e_basis = rng.integers(0, 2, n) if eve else np.full(n, -1)
    groups = {}
    for k in range(n):
        key = (int(a_bit[k]), int(a_basis[k]), int(e_basis[k]), int(b_basis[k]))
        groups[key] = groups.get(key, 0) + 1
    circuits, shots, keys = [], [], []
    for (bit, ab, eb, bb), count in groups.items():
        qr = QuantumRegister(1)
        ce = ClassicalRegister(1, 'e')
        cb = ClassicalRegister(1, 'b')
        qc = QuantumCircuit(qr, ce, cb)
        if bit:
            qc.x(0)
        if ab:
            qc.h(0)
        if eb != -1:  # Eve measures in her basis; the collapsed state is what she resends
            if eb:
                qc.h(0)
            qc.measure(0, ce[0])
            if eb:
                qc.h(0)
        if bb:
            qc.h(0)
        qc.measure(0, cb[0])
        circuits.append(qc)
        shots.append(count)
        keys.append((bit, ab, eb, bb))
    counts = run(circuits, shots)
    sifted = errors = 0
    for (bit, ab, eb, bb), c in zip(keys, counts):
        if ab != bb:
            continue
        for outcome, k in c.items():
            bob = int(outcome.split(' ')[0])  # register order: 'b e'
            sifted += k
            errors += k * (bob != bit)
    return {'photons': n, 'sifted': sifted, 'errors': errors, 'qber': errors / sifted}


bb84_clean = bb84(10000, eve=False)
bb84_eve = bb84(10000, eve=True)


# 3. E91 / CHSH ------------------------------------------------------------------------------------
def e91_E(a_deg, b_deg, shots, eve):
    variants = [None] if not eve else [0, 45]
    agree = total = 0
    for ev in variants:
        qr = QuantumRegister(2)
        ce = ClassicalRegister(1, 'e')
        cm = ClassicalRegister(2, 'm')
        qc = QuantumCircuit(qr, ce, cm)
        qc.h(0)
        qc.cx(0, 1)
        if ev is not None:  # Eve measures Bob's photon at her polariser angle, then lets it go on
            qc.ry(-2 * math.radians(ev), 1)
            qc.measure(1, ce[0])
            qc.ry(2 * math.radians(ev), 1)
        qc.ry(-2 * math.radians(a_deg), 0)
        qc.ry(-2 * math.radians(b_deg), 1)
        qc.measure(0, cm[0])
        qc.measure(1, cm[1])
        n = shots // len(variants)
        c = sim.run(qc, shots=n, seed_simulator=SEED + int(a_deg * 10 + b_deg) + (ev or 0)).result().get_counts()
        for outcome, k in c.items():
            m = outcome.split(' ')[0]  # 'm e'
            total += k
            agree += k * (m[0] == m[1])
    return (2 * agree - total) / total


def chsh(eve, shots=8000):
    E = {f'{a},{b}': e91_E(a, b, shots, eve) for a, b in [(0, 22.5), (0, 67.5), (45, 22.5), (45, 67.5)]}
    S = E['0,22.5'] - E['0,67.5'] + E['45,22.5'] + E['45,67.5']
    return {'shots_per_setting': shots, 'E': E, 'S': S}


e91_clean = chsh(False)
e91_eve = chsh(True)

result = {
    'tool': f'Qiskit {qiskit.__version__}, Qiskit Aer {qiskit_aer.__version__}',
    'backend': 'AerSimulator, ideal (no noise model), seed_simulator=42',
    'date': str(date.today()),
    'note': 'Simulation on Qiskit Aer, not quantum hardware.',
    'qrng': qrng,
    'bb84': {'clean': bb84_clean, 'eve_all': bb84_eve},
    'e91': {'clean': e91_clean, 'eve_all': e91_eve},
}
out = os.path.join(os.path.dirname(__file__), '..', 'public', 'data', 'qiskit_results.json')
os.makedirs(os.path.dirname(out), exist_ok=True)
with open(out, 'w') as f:
    json.dump(result, f, indent=1)
print(json.dumps({k: v for k, v in result.items() if k != 'qrng'}, indent=1))
print('qrng ones', qrng['ones'])