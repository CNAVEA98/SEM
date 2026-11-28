# Pendientes internos (no se muestran en el dashboard)

Puntos que requieren datos de terreno o confirmación antes de darse por cerrados. Retirados de la base de datos al profesionalizar el proyecto.

1. **TAP**: solo la SEM 2 tiene posición 2 / 23,58 kV. Las demás móviles usan 3 / 23,00 kV por defecto; falta confirmar la posición real en cada una.
2. **SEM 1, relés 760 (52-02 a 52-05)**: ya tienen mapa S7; falta activarlos y validarlos en terreno. La base de IP los registra como 750; el archivo de ajuste corresponde a 760.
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

## STMG (web 9.5, 15-11-2026)

- Entradas de contacto tomadas de los ajustes (`Ajustes_Reles/STMG/`): L90 y 850 con 52a = CI2 On y 52b = CI1 Off. Confirmar con el diagnóstico por estación (debe dar coherencia 52a/52b «OK») y pasar las filas de `pendiente` a `activo`.
- **J08/J09:** dos interruptores con un mismo 850; el selector (CI13 = J08, CI14 = J09) escoge cuál se puede cerrar y CI2 «52-J9 CERRADO» indica que el escogido está cerrado (columna `ci_selector`, lector v7.3). Confirmado en terreno el 15-11-2026: TP1 con J08 cerrado, TP2 y EM con J09. Mover el selector abre automáticamente el interruptor (confirmado por terreno el 15-11-2026), así que un cambio de selector siempre queda registrado como apertura y no puede mostrar un estado falso.
- **J07:** se lee desde el mismo 850 (CI11 «89B-J7 CERR», CI10 como 52b). CI12 = 89T-J7 (tierra), no se muestra.
- Sala 1 52-02 y 52-18: ajustes revisados (L90 fw 8.20, 52a = CI1 On, sin 52b).
- Sala 12 52-01: ajustes revisados (760 fw 5.00, 52a = Logic Input 1, sin 52b).
- Sin archivo de ajuste: TP2 J06 y EM J05/J06 (reservas; se asumen como los demás L90).
- TP1 opera hoy con J08 (respaldo) y seguirá así un tiempo: mover el selector abre el interruptor pero no cierra el otro, así que el traspaso a J09 requiere una maniobra con corte. Se mantiene la posición normal J09 (NC) / J08 (NA): en la vista STMG figura en respaldo y el registro cuenta ese tiempo. Revisar cuando vuelva a J09. El 850 de TP1 J09 mostraba el LED «Trip» encendido en la foto: revisar si hubo un disparo de J09 que motivó el respaldo.
- TP2 J14: en el archivo del relé el breaker se llama «J12» (nombre copiado); las entradas son las de J14.
- Los L90 de TP2, TP1 y EM son firmware 7.90 (confirmado en los `.urs`): mapa `UR79`.
- Lector 7.4 (cambios con el sistema apagado): validar en la sala que al iniciar se crea `datos\inicios_lector.csv` con la fila `INICIO` y que un interruptor maniobrado con el sistema apagado queda como `CAMBIO_AL_INICIAR` y aparece «hora aprox.» en la web.
- Alarmas del STMG: desde la web 10.0 alarman todos sus interruptores. Revisar en operación que la posición normal de cada uno en la BD sea la correcta (si no, alarmará en reposo) y probar el sonido en el PC de la sala (parlantes y volumen).

## Referencia: programa Demandas Instantáneas (15-11-2026)

Repositorio aparte (`Demandas-Instantaneas`, Python, función 04) que ya leyó en terreno los mismos relés. Su BD coincide con la de SIRO en IP, unit y modelo para todo el STMG, la Sala 1 y la Sala 12.
- **Potencia del 750/760 (mapa S7)**: P, Q y S en 0x0310 a 0x0312 (s16, kW x multiplicador del registro 0x0316, que vale 1, 10 o 100; formato F86) y FP en 0x0313 (x 0,01). Implementado en el lector v7.3: validar en la sala contra el panel del relé.
- **Validación de escalas**: compara la tensión implícita S/(raíz3 x I) con la medida (tolerancia 15 %, solo con I > 5 A) y revisa que el FP esté en rango. Agregado al diagnóstico en el lector v7.3.

## Prueba en la sala (15-11-2026, lector 7.3)

- 42 de 45 relés del STMG responden; estados coherentes con terreno (TP1 con J08, TP2 y EM con J09, J07 cerrado).
- Sala 1 52-18 y TP2 J03 abiertos por falla en el cable del tramo del 52-18. Su posición normal es cerrado (no se cambia).
- TP2 J06, EM J05 y EM J06 sin respuesta: quedaron en `pendiente`. El usuario revisará la comunicación de esos relés.
- EM J03 y J04 leen CERRADO (en la BD figuran como reserva con normal abierto): el usuario informará a qué cargas corresponden para corregir nombre y posición normal.

## Optimización pendiente (después de las pruebas en la sala)

Hallazgos de la revisión `/simplify` del 15-11-2026 que se dejaron para no arriesgar lo que está en prueba:
- **Lector (no se puede probar en macOS):** J07, J08 y J09 de cada estación son tres filas con la misma IP (un 850) y se leen tres veces por consulta: guardar en caché el bloque leído por IP dentro de cada ciclo. Elegir la señal `contact_input` una sola vez y que `Coherencia-52` reutilice el resultado de `Estado-52`. Releer la BD y las señales solo si cambia `BD_Moviles.csv`.
- **Web:** una sola función `vistaDe(movil, interruptor)` para decidir si un relé es del Loop Mina o del STMG (hoy el 52-01 de la Sala 12 se separa en varios lugares). Recorrer `STMG_RUTA` en `alimentacion()` y en el unilineal en vez de rutas escritas a mano. Saltar el armado del SVG del STMG si no cambió nada.
