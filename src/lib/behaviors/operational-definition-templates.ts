/**
 * Biblioteca de definiciones operacionales estándar (datos de referencia, no en BD).
 * Adaptadas de "Operational Definitions of Target Behaviors" (ABA) al castellano.
 * Se ofrecen en el formulario del catálogo de Conductas para prellenar los campos;
 * el BCBA puede ajustarlas después.
 */
export type OperationalDefinitionTemplate = {
  id: string;
  name: string;
  topographicalDefinition: string;
  examples: string;
  nonExamples: string;
};

export const OPERATIONAL_DEFINITION_TEMPLATES: OperationalDefinitionTemplate[] = [
  {
    id: "physical-aggression",
    name: "Agresión física",
    topographicalDefinition:
      "Intento (exitoso o no) de cualquier acto físico dirigido a otra persona con potencial de causar daño.",
    examples:
      "Golpear, patear, empujar, pellizcar, morder, arañar, jalar del pelo, dar cabezazos, lanzar objetos a alguien.",
    nonExamples:
      "Golpear la mesa con el puño, zapatear, apretar los dientes, cerrar los puños sin contacto.",
  },
  {
    id: "verbal-aggression",
    name: "Agresión verbal",
    topographicalDefinition:
      "Interacción con otra persona de forma amenazante o intimidante.",
    examples:
      "Insultos, amenazas, descalificaciones o apodos, gritar a alguien, burlas.",
    nonExamples:
      "Interrumpir, replicar, chistes vulgares no despectivos.",
  },
  {
    id: "non-compliance",
    name: "Incumplimiento / Negativa a tareas",
    topographicalDefinition:
      "No responder a una instrucción dentro de X segundos de haberla dado.",
    examples:
      "Decir «no», discutir la instrucción, mirar hacia otro lado o ignorar la indicación, continuar con la actividad previa.",
    nonExamples:
      "No responder por falta de comprensión; no completar la tarea por déficit de habilidad.",
  },
  {
    id: "elopement",
    name: "Fuga / Salida sin permiso (Elopement)",
    topographicalDefinition:
      "Salir o intentar salir del área designada sin obtener permiso y/o fuera de las transiciones apropiadas.",
    examples:
      "Salir del aula sin permiso, alejarse corriendo del personal, deambular por el pasillo en horario de clase.",
    nonExamples:
      "Ir al baño en una emergencia, pasar al pasillo con un pase, salir del área siguiendo instrucciones.",
  },
  {
    id: "self-injurious",
    name: "Autolesión (SIB)",
    topographicalDefinition:
      "Cualquier acto físico dirigido hacia uno mismo con potencial de causar daño.",
    examples:
      "Golpearse, morderse, pellizcarse, golpearse la cabeza, meterse los dedos en los ojos, rascarse la piel.",
    nonExamples:
      "Rascarse por una molestia, zapatear, otra estereotipia motora no dañina.",
  },
  {
    id: "property-destruction",
    name: "Destrucción de propiedad",
    topographicalDefinition:
      "Participar en una actividad que resulta o podría resultar en destrucción o deterioro de la propiedad.",
    examples:
      "Golpear un objeto contra otro con fuerza, romper materiales del aula, lanzar objetos grandes o duros o mobiliario.",
    nonExamples:
      "Mover o empujar mobiliario, dar portazos, romper lápices o crayones.",
  },
  {
    id: "tantrum",
    name: "Rabieta / Berrinche",
    topographicalDefinition:
      "Episodio que incluye dos o más de: gritar, llorar, agresión física, destrucción de propiedad, fuga y/o agresión verbal.",
    examples:
      "Tirarse al suelo pataleando mientras grita y llora.",
    nonExamples:
      "Ignorar a los adultos, sentarse con la cabeza apoyada sobre la mesa.",
  },
  {
    id: "dropping",
    name: "Dejarse caer al suelo (Dropping)",
    topographicalDefinition:
      "Pasar de estar de pie o sentado a tumbado en el suelo de manera descontrolada, fuera del contexto de la actividad en curso.",
    examples:
      "Tirarse al suelo en el pasillo, tumbarse al presentarse una demanda.",
    nonExamples:
      "Tumbarse en el suelo jugando con un juguete, tropezar o caer accidentalmente.",
  },
  {
    id: "mouthing",
    name: "Llevarse objetos a la boca (Mouthing)",
    topographicalDefinition:
      "Insertar parcial o totalmente objetos no comestibles más allá del plano de los labios, de forma no funcional (chupar, lamer, masticar). Excluye la alimentación.",
    examples:
      "Masticar lápices, tapas de botella o gomas; chupar juguetes, el pelo o el cuello de la camiseta.",
    nonExamples:
      "Lamer restos de comida de un utensilio o envase.",
  },
  {
    id: "motor-stereotypy",
    name: "Estereotipia motora",
    topographicalDefinition:
      "Movimiento repetitivo de partes del cuerpo fuera del contexto de una actividad en curso.",
    examples:
      "Aleteo de manos, balanceo del cuerpo, abrir y cerrar el puño, mover los dedos, asentir con la cabeza.",
    nonExamples:
      "Llevar el pie al ritmo de la música, imitación motora en una tarea, movimiento por espasmo muscular.",
  },
  {
    id: "vocal-stereotypy",
    name: "Estereotipia vocal",
    topographicalDefinition:
      "Vocalizaciones repetitivas (sonidos o palabras) fuera del contexto de una actividad en curso.",
    examples:
      "Ecolalia inmediata o diferida, «ee, ee, ee» fuera de una tarea de imitación, reír sin motivo, canturrear, balbucear.",
    nonExamples:
      "Repetir una instrucción dada, hacer o responder a una petición.",
  },
  {
    id: "social-isolation",
    name: "Aislamiento social",
    topographicalDefinition:
      "Alejarse del grupo, permanecer solo o evitar interactuar durante 5 minutos o más; incluye no saludar ni mirar a los pares.",
    examples:
      "Retirarse del juego grupal, no responder a los saludos de los pares, permanecer solo en un rincón.",
    nonExamples:
      "Jugar en paralelo cerca de los pares, trabajar solo en una tarea individual asignada.",
  },
  {
    id: "hyperactive",
    name: "Conducta hiperactiva",
    topographicalDefinition:
      "Movimiento corporal continuo e inapropiado al contexto cuando la expectativa es permanecer sentado o en calma.",
    examples:
      "Correr, saltar, girar en círculos, cambiar rápidamente de posición al estar sentado.",
    nonExamples:
      "Moverse durante el recreo, levantarse con permiso.",
  },
];

export function findOperationalDefinitionTemplate(
  id: string,
): OperationalDefinitionTemplate | undefined {
  return OPERATIONAL_DEFINITION_TEMPLATES.find((t) => t.id === id);
}
