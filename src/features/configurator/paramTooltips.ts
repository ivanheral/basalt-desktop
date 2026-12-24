/**
 * Descripciones concisas de cada parámetro de `basalt_config.json` v2
 * mostradas en los tooltips del Configurador.
 */
export const PARAM_TOOLTIPS: Record<string, string> = {
  // Modelos
  model:
    "Ruta al archivo .basalt del modelo que cargará Basalt. Puedes elegir uno detectado en tu carpeta de modelos o seleccionarlo manualmente.",
  alias:
    "Nombre corto y amigable expuesto en la API (/v1/models) y en el Chat. Si lo dejas vacío, se usa el nombre del archivo.",
  "max-context":
    "Tamaño máximo de ventana de contexto en tokens (prompt + respuesta). Más contexto consume más VRAM para la caché KV.",
  gpu:
    "Índice de GPU(s) a utilizar (ej. '0', '0,1' o 'all'). Selecciona varias tarjetas solo si dispones de multi-GPU.",
  kv:
    "Precisión de cuantización de la caché KV (atención). Formatos más compactos (int8, fp8, nvfp4) ahorran VRAM a cambio de una mínima pérdida de precisión. No todos los modelos soportan todos los formatos.",
  vision:
    "Activa el proyector de visión/mmproj para adjuntar imágenes en el chat ('dynamic', un tamaño o 'off'). Desactívalo en modelos solo texto.",
  "gpu-mode":
    "Estrategia de reparto multi-GPU (obligatorio con 2+ GPUs, no válido con 1): 'peer' replica/enruta, 'split' divide capas y 'pool' agrupa memoria.",
  "gpu-share":
    "Proporción de carga/memoria asignada a cada GPU (ej. '0.6,0.4' o 'auto') cuando se usan múltiples tarjetas.",
  "max-running":
    "Número máximo de peticiones generándose en paralelo (slots). Más slots aumentan el consumo de VRAM y RAM.",
  "kv-pool":
    "Comparte un bloque común de memoria KV entre conversaciones/slots para aprovechar mejor la VRAM disponible.",
  "kv-resident":
    "Cantidad de contexto/caché KV que permanece residente en VRAM sin descargarse a RAM entre turnos.",
  "idle-unload":
    "Segundos de inactividad tras los cuales el modelo se descarga por completo de memoria para liberar VRAM y RAM.",
  "idle-sleep":
    "Segundos de inactividad antes de suspender el modelo conservando parte del estado para despertarlo más rápido (solo Linux).",
  "min-free-vram-mib":
    "Margen mínimo de VRAM libre en MiB exigido antes de cargar el modelo; útil si compartes la GPU con otras apps.",
  "media-cache":
    "Guarda embeddings de imágenes ya procesadas para evitar recomputarlas en turnos siguientes de la misma conversación.",
  "fit-max-tokens":
    "Ajusta automáticamente max_tokens al espacio restante del contexto en lugar de rechazar la petición con un error.",
  grammar:
    "Activa el soporte de salidas estructuradas/gramáticas en este modelo (JSON Schema o GBNF).",

  // Hardware y offload MoE
  "pool-workers":
    "Número de hilos de CPU usados para ejecutar expertos MoE en RAM y tareas de enrutamiento. Vacío = ajuste automático según núcleos físicos.",
  "pool-affinity":
    "A qué núcleos fija los workers en CPUs híbridas: 'p-cores' prioriza rendimiento, 'all' usa todos los físicos y 'auto' equilibra ambos.",
  "expert-cache":
    "Cantidad de expertos MoE que se mantienen en VRAM. 'auto' llena la memoria libre tras reservar KV y el margen de seguridad.",
  "vram-reserve-mib":
    "VRAM (MiB) que Basalt deja libre para el sistema operativo, drivers y otras ventanas gráficas. Súbelo si sufres fallos OOM.",
  "ram-reserve-mib":
    "RAM mínima (MiB) que Basalt deja intacta para el sistema operativo antes de cargar expertos en memoria.",
  "resident-budget-gib":
    "Tope máximo de GiB de RAM dedicados a expertos MoE residentes (prioriza los expertos más usados).",
  "peer-reserve-mib":
    "VRAM (MiB) reservada libre en las GPUs secundarias en configuraciones multi-GPU peer.",
  "ple-io":
    "Cómo se lee la tabla n-gram/PLE: 'direct' lee desde el SSD en bloques de 4 KiB ahorrando RAM; 'ram' la mantiene fija en memoria.",
  "ple-row-cache":
    "Número de filas de la tabla n-gram cacheadas en RAM (~90 bytes por fila) para acelerar accesos repetidos.",
  "prefill-cpu-share":
    "Fracción (0.0–1.0) del trabajo de prefill (lectura del prompt) que se delega a la CPU cuando conviene paralelizar con la GPU.",
  prefill:
    "Tamaño de bloque (chunk) al procesar prompts largos. 'auto' lo calcula dinámicamente; valores menores reducen picos de memoria.",
  "adapt-swaps":
    "Máximo de expertos intercambiados entre RAM y VRAM por ronda durante la adaptación dinámica en tiempo de ejecución.",
  "resident-experts":
    "Mantiene los expertos MoE en memoria RAM page-locked (fijada) para transferencias PCIe más rápidas hacia la GPU.",
  "mmap-experts":
    "Accede a los expertos MoE mediante memory-mapping del archivo en disco en lugar de copiarlos por completo a RAM.",
  "resident-cpu-experts":
    "Usa RAM ordinaria para expertos en CPU junto con mmap-experts cuando no conviene fijar toda la memoria como page-locked.",
  "peer-exclusive":
    "En multi-GPU peer, evita duplicar en RAM los expertos que ya residen exclusivamente en la VRAM de las GPUs secundarias.",
  spec:
    "Número máximo de tokens candidatos propuestos por ronda en speculative decoding. 0 o 1 lo desactiva. No todos los motores/modelos aceptan este flag.",
  drafter:
    "Método de drafting especulativo en packs compatibles: 'mtp' (multi-token prediction), 'dflash2' o 'dmtp' (combinación de ambos).",
  "suffix-draft":
    "Tokens propuestos mediante coincidencia con el propio prompt (prompt lookup), muy útil al editar código o repetir texto.",
  "mtp-window":
    "Tamaño de la ventana de atención (en celdas) usada por el drafter MTP. 0 utiliza toda la ventana disponible.",
  "expert-profile-save":
    "Ruta de un archivo .prof donde Basalt guarda qué expertos se activan más frecuentemente para precargarlos al arrancar.",
  "conversation-cache-disk-mib":
    "Espacio en disco (MiB) dedicado a guardar cachés KV de conversaciones antiguas fuera de RAM y VRAM.",
  "relaxed-drafting":
    "Relaja ligeramente el criterio de aceptación del drafting en Flash-Next para ganar velocidad (en modo greedy/JSON sigue siendo exacto).",

  // Servidor y red
  host:
    "Dirección IP en la que escucha la API HTTP. Usa '127.0.0.1' para acceso solo local; si usas '0.0.0.0' añade --api-key en CLI.",
  port:
    "Puerto HTTP principal de la API compatible con OpenAI/Anthropic y de la interfaz web integrada.",
  "web-host":
    "Dirección IP exclusiva para servir la web integrada cuando se separa del puerto de la API (requiere web-port).",
  "web-port":
    "Puerto separado para la interfaz web integrada, distinto de 'port', útil para exponer API y panel por separado.",
  "health-loading":
    "Código HTTP que devuelve /health mientras el modelo sigue cargando: '200' indica vivo (loaded: false) y '503' bloquea proxies hasta estar listo.",
  "max-loaded-models":
    "Cantidad máxima de modelos distintos que el servidor puede mantener cargados en memoria al mismo tiempo.",
  "max-payload-mib":
    "Tamaño máximo permitido (MiB) para el cuerpo JSON de una petición HTTP (por ejemplo, prompts con imágenes grandes).",
  "max-queue":
    "Número máximo de peticiones en espera cuando todos los slots están ocupados; al superarlo responde HTTP 429.",
  "queue-timeout":
    "Segundos máximos que una petición puede esperar en cola antes de cancelar con HTTP 503.",
  "stall-seconds":
    "Segundos sin progreso antes de considerar que la generación se ha bloqueado. Conviene subirlo si los expertos se leen desde SSD.",
  "cors-origin":
    "Orígenes permitidos por CORS (separados por comas, ej. 'http://localhost:3000' o '*') para consumir la API desde navegadores.",
  "allowed-host":
    "Cabeceras Host permitidas por seguridad (separadas por comas). Por defecto solo acepta localhost/127.0.0.1.",
  "session-headers":
    "Cabecera HTTP personalizada para identificar la sesión y reutilizar la caché KV (tiene prioridad sobre x-opencode-session-id).",
  "totals-file":
    "Ruta al archivo JSON donde Basalt acumula contadores totales de tokens y uso, o 'none'/'off' para no escribirlo.",
  "more-samplers":
    "Habilita samplers avanzados adicionales (TFS, typical, top-a, XTC, dynatemp y smoothing) en el servidor.",
  "gbnf-grammar":
    "Habilita validación de salida con gramáticas GBNF a nivel de servidor para forzar formatos estrictos.",
  open:
    "Abre automáticamente la interfaz web integrada de Basalt en el navegador cuando el servidor termina de cargar.",
  lazy:
    "Arranca el servidor HTTP sin cargar los pesos inmediatamente; el modelo se carga al recibir la primera petición.",
  debug:
    "Activa registros detallados por petición y salida sin procesar en la consola de logs para depuración.",
  "request-lines":
    "Imprime una línea de resumen en stdout por cada turno atendido (tokens, velocidad y caché).",

  // Razonamiento y muestreo
  "reasoning-effort":
    "Nivel de esfuerzo de razonamiento interno por defecto cuando la petición no lo especifica (de 'none' a 'max').",
  "reasoning-budget-tokens":
    "Límite máximo de tokens dedicados al razonamiento interno antes de pasar a la respuesta final (0 = sin límite explícito).",
  "reasoning-wrap-up":
    "Cómo cierra el razonamiento al agotar el presupuesto: 'model' añade una frase de cierre del modelo; 'bare' inserta solo el marcador.",
  "thinking-loop-tokens":
    "Detecta y corta bucles repetitivos dentro del bloque de pensamiento tras N tokens repetidos (0 desactiva la protección).",
  "thinking-max-codeblocks":
    "Número máximo de bloques de código permitidos dentro del pensamiento interno para evitar que escriba código dos veces.",
  "answer-room":
    "Tokens reservados para la respuesta final tras el razonamiento ('auto' o número fijo) para que no se quede sin espacio.",
  "script-filter":
    "Reduce o bloquea caracteres de alfabetos ajenos al prompt (por ejemplo fugas CJK o latinas no solicitadas).",
  "force-call-on-reopen":
    "Fuerza la llamada a una herramienta cuando hay tools disponibles y el flujo reabre el turno del modelo.",
  temperature:
    "Controla la aleatoriedad del texto generado: 0 es determinista/preciso; valores más altos (0.7–1.2) dan respuestas más variadas.",
  "thinking-temperature":
    "Temperatura aplicada exclusivamente durante el bloque de razonamiento interno, separada de la respuesta final.",
  "top-p":
    "Muestreo nucleus: solo elige tokens cuya probabilidad acumulada alcance este porcentaje (0.9–0.95 es típico).",
  "top-k":
    "Limita la elección en cada paso a los K tokens más probables (0 desactiva el corte).",
  "min-p":
    "Descarta tokens cuya probabilidad sea inferior a min_p veces la del token más probable; ayuda a mantener coherencia.",
  "presence-penalty":
    "Penaliza cualquier token que ya haya aparecido al menos una vez para fomentar nuevos temas.",
  "frequency-penalty":
    "Penaliza cada token en proporción a cuántas veces se ha repetido ya en el texto.",
  "repetition-penalty":
    "Factor multiplicativo contra repeticiones recientes (1.0 = sin penalización; 1.05–1.15 suele bastar).",
  "penalty-last-n":
    "Número de tokens recientes que se revisan al aplicar las penalizaciones de repetición.",
  seed:
    "Semilla fija para reproducir exactamente la misma generación con el mismo prompt y parámetros (vacío = aleatoria).",
  tfs:
    "Tail Free Sampling: recorta la cola de tokens improbables según la curvatura de la distribución.",
  typical:
    "Muestreo localmente típico: prioriza tokens cuya sorpresa esté cerca de la entropía esperada.",
  "top-a":
    "Filtra tokens en función del cuadrado de la probabilidad máxima; más estricto cuando el modelo está muy seguro.",
  "xtc-threshold":
    "Umbral mínimo de probabilidad a partir del cual XTC puede excluir los tokens más obvios.",
  "xtc-probability":
    "Probabilidad de aplicar la exclusión XTC en cada paso para incrementar la creatividad.",
  "dynatemp-min":
    "Temperatura mínima del muestreo dinámico cuando el modelo tiene alta confianza.",
  "dynatemp-max":
    "Temperatura máxima del muestreo dinámico cuando el modelo tiene incertidumbre.",
  "dynatemp-exponent":
    "Exponente que controla la curva de transición entre dynatemp-min y dynatemp-max.",
  "smoothing-factor":
    "Factor de suavizado cuadrático de probabilidades (0 = desactivado).",
  "smoothing-curve":
    "Exponente de curvatura usado junto con smoothing-factor.",

  // Avanzado
  "extra-cli-args":
    "Flags adicionales añadidos tal cual al comando 'basalt serve'. Úsalo para --api-key, --api-key-file o flags experimentales aún no listados.",
  "custom-scope":
    "Sección del archivo basalt_config.json v2 donde se insertará la clave personalizada.",
  "custom-key":
    "Nombre exacto de la clave JSON que se añadirá o sobrescribirá en la sección elegida.",
  "custom-type":
    "Tipo de dato con el que se serializará el valor en JSON (texto, número, booleano o JSON literal).",
  "custom-value":
    "Valor asignado a la clave personalizada. Si el tipo es 'json', introduce un objeto, array o literal válido.",
};
