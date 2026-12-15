"""
Q-Day Pipeline: a QPUF model on Qiskit Aer, for device identity at pump station N4 (Viramgam).

Each controller is a 4-qubit circuit with secret rotation angles (3 layers of Ry, Rz and a CX ring). The angles stand in
for manufacturing variation; the same depolarising and readout noise model is applied to every device. A challenge is
8 bits: the first 4 flip qubits with X, the last 4 put qubits in superposition with H. The response is the distribution
of the 16 outcomes over the shots.

Enrolment: the genuine N4 controller answers 16 challenges (4,096 shots each); the distributions are its fingerprint.
Verification: a device answers again (1,024 shots, fresh seed); the score is the Bhattacharyya coefficient
sum(sqrt(p * q)) averaged over the challenges. Six genuine re-reads and six fake controllers are recorded.

Challenges are drawn from the CCNOT QRNG bits in qiskit/qrng_ccnot_bits.txt.
Simulation on Qiskit Aer: physical unclonability is not established; anyone who knows a device's angles can clone it.
Writes public/data/qpuf_crps.json. Run: python qiskit/qpuf_crps.py
"""
import json
import os
from datetime import date

import numpy as np
import qiskit
import qiskit_aer
from qiskit import QuantumCircuit, transpile
from qiskit_aer import AerSimulator
from qiskit_aer.noise import NoiseModel, ReadoutError, depolarizing_error

HERE = os.path.dirname(__file__)
NQ = 4
noise = NoiseModel()
noise.add_all_qubit_quantum_error(depolarizing_error(0.01, 1), ['ry', 'rz', 'x', 'h'])
noise.add_all_qubit_quantum_error(depolarizing_error(0.02, 2), ['cx'])
noise.add_all_qubit_readout_error(ReadoutError([[0.98, 0.02], [0.02, 0.98]]))
sim = AerSimulator(noise_model=noise)

bits = open(os.path.join(HERE, 'qrng_ccnot_bits.txt')).read(16 * 8)
CHALLENGES = [bits[8 * k: 8 * k + 8] for k in range(16)]


def device(seed):
    return np.random.default_rng(seed).uniform(0, 2 * np.pi, size=(3, NQ, 2))


def circuit(params, challenge):
    qc = QuantumCircuit(NQ)
    for i in range(NQ):
        if challenge[i] == '1':
            qc.x(i)
        if challenge[NQ + i] == '1':
            qc.h(i)
    for layer in range(3):
        for i in range(NQ):
            qc.ry(float(params[layer, i, 0]), i)
            qc.rz(float(params[layer, i, 1]), i)
        if layer < 2:
            for i in range(NQ):
                qc.cx(i, (i + 1) % NQ)
    qc.measure_all()
    return qc


def respond(params, shots, seed):
    out = []
    for k, ch in enumerate(CHALLENGES):
        qc = transpile(circuit(params, ch), sim, optimization_level=0)
        c = sim.run(qc, shots=shots, seed_simulator=seed * 100 + k).result().get_counts()
        p = [c.get(format(v, f'0{NQ}b'), 0) / shots for v in range(2 ** NQ)]
        out.append([round(x, 5) for x in p])
    return out


def bc(p, q):
    return float(sum(np.sqrt(a * b) for a, b in zip(p, q)))


GENUINE = device(1001)  # the N4 controller
enrolled = respond(GENUINE, 4096, 1)
genuine = [respond(GENUINE, 1024, 10 + s) for s in range(6)]
fakes = [respond(device(2001 + f), 1024, 30 + f) for f in range(6)]
score = lambda resp: float(np.mean([bc(enrolled[k], resp[k]) for k in range(len(CHALLENGES))]))
g_scores = [score(r) for r in genuine]
f_scores = [score(r) for r in fakes]
threshold = (np.mean(g_scores) + np.mean(f_scores)) / 2

result = {
    'tool': f'Qiskit {qiskit.__version__}, Qiskit Aer {qiskit_aer.__version__}',
    'backend': 'AerSimulator with a noise model: depolarising 1% (1-qubit), 2% (CX), readout error 2%',
    'date': str(date.today()),
    'note': 'QPUF model on a simulator: physical unclonability is not established; device uniqueness comes from secret circuit angles.',
    'qubits': NQ,
    'challenges': CHALLENGES,
    'enrolled': enrolled,
    'genuine': genuine,
    'fake': fakes,
    'scores': {'genuine': g_scores, 'fake': f_scores},
    'threshold': float(threshold),
}
out = os.path.join(HERE, '..', 'public', 'data', 'qpuf_crps.json')
with open(out, 'w') as f:
    json.dump(result, f)
print('genuine', [round(x, 4) for x in g_scores])
print('fake   ', [round(x, 4) for x in f_scores])
print('threshold', round(threshold, 4))