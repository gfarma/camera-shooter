# Διαβάζει μοντέλο IQE (πλέγμα, σκελετός, κινήσεις) και δίνει τις θέσεις των κορυφών σε κάθε στιγμή της κίνησης.
import shlex
import numpy as np


def matrix(v):
    x, y, z, w = np.array(v[3:7]) / np.linalg.norm(v[3:7])
    m = np.eye(4)
    m[:3, :3] = np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)], [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]]) * (v[7:10] or 1)
    m[:3, 3] = v[:3]
    return m


class IQE:
    def __init__(self, path):
        self.joints, self.parent, self.meshes, self.anims = [], [], [], {}
        rest, mesh, anim, frame = [], None, None, None
        for line in open(path):
            key, _, text = line.partition(' ')
            key = key.strip()
            if key == 'joint':
                name, parent = shlex.split(text)
                self.joints.append(name)
                self.parent.append(int(parent))
            elif key == 'pq':
                (rest if frame is None else frame).append([float(x) for x in text.split()])
            elif key == 'mesh':
                mesh = dict(name=shlex.split(text)[0], vp=[], vt=[], vb=[], fm=[])
                self.meshes.append(mesh)
            elif key in ('vp', 'vt', 'vb'):
                mesh[key].append([float(x) for x in text.split()])
            elif key == 'fm':
                mesh['fm'].append([int(x) for x in text.split()])
            elif key == 'animation':
                anim = self.anims[shlex.split(text)[0]] = []
            elif key == 'frame':
                frame = []
                anim.append(frame)
        self.inverse = [np.linalg.inv(m) for m in self.world(rest)]
        for m in self.meshes:
            m['weight'] = np.zeros((len(m['vp']), len(self.joints)))
            for i, b in enumerate(m['vb']):
                for j in range(0, len(b) - 1, 2):
                    m['weight'][i, int(b[j])] += b[j + 1]
            m['weight'] /= np.maximum(m['weight'].sum(1, keepdims=True), 1e-6)
            m['rest'] = np.c_[np.array(m['vp'])[:, :3], np.ones(len(m['vp']))]

    def world(self, pose):
        out = []
        for parent, v in zip(self.parent, pose):
            out.append(matrix(v) if parent < 0 else out[parent] @ matrix(v))
        return out

    def skin(self, anim, k):  # k από 0 έως 1
        frames = self.anims[anim]
        move = np.array([a @ b for a, b in zip(self.world(frames[round(k * (len(frames) - 1))]), self.inverse)])
        return [np.einsum('ij,jkl,il->ik', m['weight'], move, m['rest'])[:, :3] for m in self.meshes]
