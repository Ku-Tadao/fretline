"""Keep the trained neural network, perform the Fourier transforms outside ONNX.

The pinned export implements FFT as four 4096-tap convolutions and unrolls
overlap-add normalization into over 21,000 nodes. This exhausts DirectML memory
on some 12 GB devices. Replace these transforms with standard local NumPy FFTs.
This is only run on a private, checksum-verified local checkpoint at setup.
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
            out=n.output[0] if not tag else n.name+'/'+tag
            new=schema.NodeProto(name=n.name+'/'+(tag or 'gate'),op_type=kind,input=src,output=[out])
            updated.append(new)
            return out
        x=op('Mul',[n.input[0],half.name],'half')
        tanh=op('Tanh',[x],'tanh')
        val=op('Mul',[tanh,half.name],'scale')
        op('Add',[val,half.name],'')
    del graph.node[:]
    graph.node.extend(updated)


def prepare(source, target, schema):
    model = schema.ModelProto()
    model.ParseFromString(source.read_bytes())
    graph = model.graph
    if len(graph.node) != 24819 or graph.node[195].name != '/real_stft/Conv':
        raise RuntimeError('Unexpected graph. Verify the model hash.')

    def tensor(container, name, shape):
        v = container.add()
        v.name = name
        v.type.tensor_type.elem_type = schema.TensorProto.FLOAT
        for d in shape:
            v.type.tensor_type.shape.dim.add().dim_value = d

    del graph.output[:]
    inputs = ['/real_stft/Conv_output_0','/real_stft/Conv_1_output_0']
    for name in inputs:
        tensor(graph.input,name,[2,2049,340])
    for name in ['/real_istft/Gather_5_output_0','/real_istft/Gather_6_output_0']:
        tensor(graph.output,name,[12,2049,340])
    tensor(graph.output,'/Add_4_output_0',[1,6,2,343980])
    required = {out.name for out in graph.output}
    keep = []
    for node in reversed(graph.node):
        if not required.isdisjoint(node.output) and node.output[0] not in inputs:
            keep.append(node)
            required.update(node.input)
    del graph.node[:]
    graph.node.extend(reversed(keep))
    expand_gates(graph,schema)
    model.doc_string = 'Fretline local inference graph. Fourier transforms externalized, sigmoid gates expanded.'
    target.write_bytes(model.SerializeToString())
    print('Prepared split model with',len(graph.node),'nodes.')


if __name__ == '__main__':
    sys.path.insert(0,str(ROOT / '.cache' / 'graph-tools' / 'onnx'))
    import onnx_ml_pb2
    prepare(MODELS/'htdemucs_6s_fp16weights.onnx', MODELS/'demucs-fft-v1.onnx', onnx_ml_pb2)
