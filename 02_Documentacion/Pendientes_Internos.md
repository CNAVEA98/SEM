# Pendientes internos (no se muestran en el dashboard)

Puntos que requieren datos de terreno o confirmación antes de darse por cerrados. Retirados de la base de datos al profesionalizar el proyecto.

1. **TAP**: solo la SEM 2 tiene posición 2 / 23,58 kV. Las demás móviles usan 3 / 23,00 kV por defecto; falta confirmar la posición real en cada una.
2. **SEM 1, relés 760 (52-02 a 52-05)**: falta el mapa Modbus (S7). La base de IP los registra como 750; el archivo de ajuste corresponde a 760.
3. **SEM 4**: se configuró igual que la SEM 2 sin contar con archivos de ajuste.
4. **SEM 5, F35**: no hay archivo de ajuste en la carpeta; las entradas de contacto se tomaron de la SEM 6/7. La nomenclatura del relé (L02…L05) difiere de la del dashboard (52-02…52-05).
5. **Mapa S8 (845/850)**: direcciones tomadas como registro 3xxxx menos 30001; contact_input como bit 0 de la entrada 1. Verificar contra un relé real.
6. **Razón TP**: 57,5 frente a 60, sin confirmar.
7. **Nomenclatura**: las etiquetas de los interruptores en el diagrama unifilar no provienen del plano oficial.

## Notas de la BD antes de la limpieza
- SEM 1 52-00 | 745: 52a = Logic Input 1 "Int 23kV Cerrado" (On = cerrado), 52b = LI2 "Int 23kV Abierto" (Off con el interruptor cerrado). PDF 52-0. fw 5.24. Validar en terreno.
- SEM 1 52-01 | 745: 52a = LI6 "6.9 Kv Cerrado", 52b = LI7 "6.9 Kv Abierto". PDF 52-0. fw 5.24. Validar en terreno.
- SEM 1 52-02 | 760 (archivo 52-2, fw 7.46): 52a = Logic Input 1 (Contact Close: On = cerrado), LI2 = Breaker Connected. La Base de IP dice 750, el order code del archivo es 760. Falta mapa Modbus (S7) para leerlo.
- SEM 1 52-03 | 760 (archivo 52-3, fw 7.46): 52a = Logic Input 1 (Contact Close: On = cerrado), LI2 = Breaker Connected. La Base de IP dice 750, el order code del archivo es 760. Falta mapa Modbus (S7) para leerlo.
- SEM 1 52-04 | 760 (archivo 52-4, fw 7.46): 52a = Logic Input 1 (Contact Close: On = cerrado), LI2 = Breaker Connected. La Base de IP dice 750, el order code del archivo es 760. Falta mapa Modbus (S7) para leerlo.
- SEM 1 52-05 | 760 (archivo 52-5, fw 7.46): 52a = Logic Input 1 (Contact Close: On = cerrado), LI2 = Breaker Connected. La Base de IP dice 750, el order code del archivo es 760. Falta mapa Modbus (S7) para leerlo.
- SEM 2 52-00 | 845 J01: Breaker 1 "52-23KV": 52a = CI1 On y 52b = CI1 Off (MISMO contacto "52-0 Close"). fw 4.3X. El 845 mide tension (TP 6,9/0,12) en 6,9 kV, corriente = banco J1 (23 kV).
- SEM 2 52-01 | 845 J01: Breaker 2 "52-6,9KV": 52a = CI7 Off ("52-1 Open": cerrado con la CI apagada). CI8 "52-1 Close" (On con el interruptor cerrado) se usa solo para validar.
- SEM 2 52-02 | 850 J02: 52a = CI5 Off y 52b = CI5 On (MISMO contacto "52 Open": cerrado con la CI apagada). Alimentador L01. fw 4.3X.
- SEM 2 52-03 | 850 J03: 52a = CI5 Off y 52b = CI5 On (MISMO contacto "52 Open": cerrado con la CI apagada). Alimentador L02. fw 4.3X.
- SEM 2 52-04 | 850 J04: 52a = CI5 Off y 52b = CI5 On (MISMO contacto "52 Open": cerrado con la CI apagada). Alimentador L03. fw 4.3X.
- SEM 2 52-05 | 850 J05: 52a = CI5 Off y 52b = CI5 On (MISMO contacto "52 Open": cerrado con la CI apagada). Alimentador L04. fw 4.3X.
- SEM 3 52-00 | 845 SEM 3: 52a = CI1 On ("INT 23kV CERR"), 52b = CI7 ("INT 23KV ABIE"). TP 23/0,12 kV (ratio 191,66). fw 4.3X.
- SEM 3 52-01 | 845 SEM 3: 52a = CI9 On ("INT6.9KV CERR"), 52b = CI13 ("INT6.9KV ABIE"). El 845 solo mide tension en 23 kV.
- SEM 3 52-02 | 850 L02 SEM 3: 52a = CI1 On ("INT CERR"), 52b = CI9 ("INT ABIERTO"). Alimentador L01. fw 4.3X.
- SEM 3 52-03 | 850 SEM 3: 52a = CI1 On y 52b = CI1 Off (MISMO contacto "52-n Cerrado"). Alimentador L02. fw 4.3X.
- SEM 3 52-04 | 850 SEM 3: 52a = CI1 On y 52b = CI1 Off (MISMO contacto "52-n Cerrado"). Alimentador L03. fw 4.3X.
- SEM 3 52-05 | 850 SEM 3: 52a = CI1 On y 52b = CI1 Off (MISMO contacto "52-n Cerrado"). Alimentador L04. fw 4.3X.
- SEM 4 52-00 | Segun usuario: SEM 4 igual que SEM 2 (sin ajustes en la carpeta, sin verificar).
- SEM 4 52-01 | Segun usuario: igual que SEM 2 (sin ajustes en la carpeta, sin verificar).
- SEM 4 52-02 | Segun usuario: igual que SEM 2 (sin ajustes en la carpeta, sin verificar).
- SEM 4 52-03 | Segun usuario: igual que SEM 2 (sin ajustes en la carpeta, sin verificar).
- SEM 4 52-04 | Segun usuario: igual que SEM 2 (sin ajustes en la carpeta, sin verificar).
- SEM 4 52-05 | Segun usuario: igual que SEM 2 (sin ajustes en la carpeta, sin verificar).
- SEM 5 52-00 | T60 Source 1 "HV TRA" (CT F1, VT F5). 52a = CI1 "-Q0 CERRADO" (On), 52b = CI2 "-Q0 ABIERTO" (Off cerrado). fw 6.0X.
- SEM 5 52-01 | T60 Source 2 "LV TRA" (CT M1, solo corriente). Rele lo llama L01 = general 6,9 kV (L0). 52a = CI3 (On), 52b = CI4 (Off cerrado).
- SEM 5 52-02 | F35 Source 1 (relé lo llama L02, aqui L01), TP en barra. 52a = CI1 "CERRADO" (On), 52b = CI2 "ABIERTO" (Off cerrado). SIN archivo de ajuste del F35 en la carpeta: confirmar.
- SEM 5 52-03 | F35 Source 2 (relé lo llama L03, aqui L02), TP en barra. 52a = CI3 "CERRADO" (On), 52b = CI4 "ABIERTO" (Off cerrado). SIN archivo de ajuste del F35 en la carpeta: confirmar.
- SEM 5 52-04 | F35 Source 3 (relé lo llama L04, aqui L03), TP en barra. 52a = CI5 "CERRADO" (On), 52b = CI6 "ABIERTO" (Off cerrado). SIN archivo de ajuste del F35 en la carpeta: confirmar.
- SEM 5 52-05 | F35 Source 4 (relé lo llama L05, aqui L04), TP en barra. 52a = CI7 "CERRADO" (On), 52b = CI8 "ABIERTO" (Off cerrado). SIN archivo de ajuste del F35 en la carpeta: confirmar.
- SEM 6 52-00 | T60 Source 1 "HV TRA" (CT F1, VT F5). 52a = CI1 "-Q0 CERRADO" (On), 52b = CI2 "-Q0 ABIERTO" (Off cerrado). fw 8.6X.
- SEM 6 52-01 | T60 Source 2 "LV TRA" (CT M1, solo corriente). Rele lo llama L01 = general 6,9 kV (L0). 52a = CI3 (On), 52b = CI4 (Off cerrado).
- SEM 6 52-02 | F35 Source 1 (relé lo llama L02, aqui L01), TP en barra. 52a = CI1 "CERRADO" (On), 52b = CI2 "ABIERTO" (Off cerrado).
- SEM 6 52-03 | F35 Source 2 (relé lo llama L03, aqui L02), TP en barra. 52a = CI3 "CERRADO" (On), 52b = CI4 "ABIERTO" (Off cerrado).
- SEM 6 52-04 | F35 Source 3 (relé lo llama L04, aqui L03), TP en barra. 52a = CI5 "CERRADO" (On), 52b = CI6 "ABIERTO" (Off cerrado).
- SEM 6 52-05 | F35 Source 4 (relé lo llama L05, aqui L04), TP en barra. 52a = CI7 "CERRADO" (On), 52b = CI8 "ABIERTO" (Off cerrado).
- SEM 7 52-00 | T60 Source 1 "HV TRA" (CT F1, VT F5). 52a = CI1 "-Q0 CERRADO" (On), 52b = CI2 "-Q0 ABIERTO" (Off cerrado). fw 6.0X.
- SEM 7 52-01 | T60 Source 2 "LV TRA" (CT M1, solo corriente). Rele lo llama L01 = general 6,9 kV (L0). 52a = CI3 (On), 52b = CI4 (Off cerrado).
- SEM 7 52-02 | F35 Source 1 (relé lo llama L02, aqui L01), TP en barra. 52a = CI1 "CERRADO" (On), 52b = CI2 "ABIERTO" (Off cerrado).
- SEM 7 52-03 | F35 Source 2 (relé lo llama L03, aqui L02), TP en barra. 52a = CI3 "CERRADO" (On), 52b = CI4 "ABIERTO" (Off cerrado).
- SEM 7 52-04 | F35 Source 3 (relé lo llama L04, aqui L03), TP en barra. 52a = CI5 "CERRADO" (On), 52b = CI6 "ABIERTO" (Off cerrado).
- SEM 7 52-05 | F35 Source 4 (relé lo llama L05, aqui L04), TP en barra. 52a = CI7 "CERRADO" (On), 52b = CI8 "ABIERTO" (Off cerrado).