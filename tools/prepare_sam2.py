# NIEPRZETESTOWANE: pomocnik do kwantyzacji int8 modeli ONNX dla Figury.
# Użycie: python tools/prepare_sam2.py wejscie.onnx wyjscie.onnx
# Wymaga: pip install onnx onnxruntime
import sys
from onnxruntime.quantization import quantize_dynamic, QuantType

if len(sys.argv) != 3:
    sys.exit("Użycie: prepare_sam2.py wejscie.onnx wyjscie.onnx")
quantize_dynamic(sys.argv[1], sys.argv[2], weight_type=QuantType.QInt8)
print("Gotowe. Sprawdź jakość w „Test modelu” – kwantyzacja może pogorszyć maski.")
