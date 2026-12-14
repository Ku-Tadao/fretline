"""Turn a downloaded separation graph into the one Fretline runs. Only run on checksum-verified local files.

gates:  rewrite sigmoid gates as (tanh(x/2)+1)/2. Unpatched, DirectML puts BS-RoFormer SW over 100% off CPU.
demucs: also cut HT-Demucs's convolution STFT and unrolled ISTFT out of the graph (over 21,000 nodes that
        exhaust DirectML memory on some 12 GB cards); fourier.py does them with NumPy FFTs instead.
"""
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
MODELS = ROOT / 'runtime' / 'models'


def expand_gates(graph, schema):
    # Keep gate and signal distinct. Fused split/sigmoid/multiply can alias the two halves
    # on DirectML. The equivalent sigmoid(x) = (tanh(x/2)+1)/2 avoids this fusion.
    half=graph.initializer.add()
    half.name='fretline_half'
    half.data_type=schema.TensorProto.FLOAT
    half.float_data.append(0.5)
    updated=[]
    for n in graph.node:
        if n.op_type!='Sigmoid':
            updated.append(n)
            continue
        def op(kind,src,tag):
            out=n.output[0] if not tag else n.output[0]+'/'+tag
            new=schema.NodeProto(name=n.output[0]+'/'+(tag or 'gate'),op_type=kind,input=src,output=[out])
            updated.append(new)
            return out
        x=op('Mul',[n.input[0],half.name],'half')
        tanh=op('Tanh',[x],'tanh')
        val=op('Mul',[tanh,half.name],'scale')
        op('Add',[val,half.name],'')
    del graph.node[:]
    graph.node.extend(updated)


def cut_demucs(graph, schema, stems):
    def tensor(container, name, shape):
        v = container.add()
        v.name = name
        v.type.tensor_type.elem_type = schema.TensorProto.FLOAT
        for d in shape:
            v.type.tensor_type.shape.dim.add().dim_value = d

    made = {o for node in graph.node for o in node.output}
    inputs = ['/real_stft/Conv_output_0','/real_stft/Conv_1_output_0']
    outputs = ['/real_istft/Gather_5_output_0','/real_istft/Gather_6_output_0','/Add_4_output_0']
    if not made.issuperset(inputs+outputs):
        raise RuntimeError('Unexpected Demucs graph. Verify the model hash.')
    del graph.output[:]
    for name in inputs:
        tensor(graph.input,name,[2,2049,340])
    for name in outputs[:2]:
        tensor(graph.output,name,[2*stems,2049,340])
    tensor(graph.output,outputs[2],[1,stems,2,343980])
    required = set(outputs)
    keep = []
    for node in reversed(graph.node):
        if not required.isdisjoint(node.output) and node.output[0] not in inputs:
            keep.append(node)
            required.update(node.input)
    del graph.node[:]
    graph.node.extend(reversed(keep))


def prepare(kind, source, target, schema, stems=6):
    model = schema.ModelProto()
    model.ParseFromString(source.read_bytes())
    if kind == 'demucs':
        cut_demucs(model.graph, schema, stems)
    expand_gates(model.graph, schema)
    model.doc_string = 'Fretline local inference graph: ' + kind + ' preparation.'
    target.write_bytes(model.SerializeToString())
    print('Prepared', target.name, 'with', len(model.graph.node), 'nodes.')
