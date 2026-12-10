# Folder Nodes

[English](../../README.md) · [简体中文](README.zh-CN.md) · [繁體中文](README.zh-TW.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [Deutsch](README.de.md) · [Français](README.fr.md) · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · [Русский](README.ru.md) · [Tiếng Việt](README.vi.md) · [العربية](README.ar.md)

Folder Nodes une una carpeta de Obsidian con una nota Markdown del mismo nombre. Por ejemplo, la carpeta A y la nota A/A.md forman un nodo completo. Si falta una parte, aparecerá «Incompleto»: el complemento no crea ni mueve archivos por su cuenta.

Esta es una guía breve de uso y precauciones. Los casos avanzados se explican en las guías completas en [inglés](../../README.md) y [chino simplificado](README.zh-CN.md).

## Instalación

En « Ajustes → Complementos comunitarios → Buscar », busca Folder Nodes, instálalo y actívalo. Si no aparece, descarga `folder-nodes-<version>.zip` desde [Releases](https://github.com/ZHYX91/obsidian-folder-nodes/releases) y extrae la carpeta `folder-nodes` en `Vault/.obsidian/plugins/`. El ZIP ya contiene la carpeta del complemento; no lo extraigas dentro de `plugins/folder-nodes/`.

También puedes colocar `main.js`, `manifest.json` y `styles.css` de la misma versión directamente en `Vault/.obsidian/plugins/folder-nodes/`. Recarga Obsidian y activa el complemento. No mezcles versiones. Al actualizar, conserva `data.json` para mantener las preferencias y reglas de exclusión.

## Uso

1. Usa «Nuevo nodo» para crear la carpeta y la nota juntas. Haz clic en el nombre de la carpeta para abrir su nota. En «Contenido del nodo» puedes ver los nodos hijos, las fotos, los vídeos y otros archivos.
2. Comprueba que dentro de A exista A/A.md. Si falta algo, créalo cuando lo necesites o marca el elemento como «No administrado».
3. Abre el gráfico de nodos. «Global» enseña todos los nodos administrados, «Subárbol» enseña un nodo y sus descendientes, y «Local» muestra su entorno. Puedes cambiar entre 2D y 3D y activar los enlaces entre notas.

En el escritorio, arrastra las tarjetas de **Contenido del nodo** para ordenar los nodos que comparten un mismo padre. Para cambiar de padre, suelta el nodo sobre la carpeta de destino en el explorador de archivos. Para colocarlo justo antes o después de otro nodo, activa el orden manual de los hijos en el padre. En Android puedes mover y ordenar los nodos desde el menú.

En el grafo 2D de escritorio, usa **Reorganizar nodos** para reordenar los hijos de un nodo con orden manual. Para mover un nodo a otra carpeta, activa **Gráfico de nodos → Permitir arrastrar para cambiar la jerarquía de nodos** (desactivado por defecto), suéltalo en el centro del nuevo padre y confirma el destino. En cualquier grafo, selecciona un nodo que se pueda mover y usa **Mover nodo** para moverlo o reordenarlo manualmente.

Usa **Orden del álbum** para ordenar el álbum. **Copiar todos los enlaces de imágenes** copia en ese orden los enlaces de todas las imágenes, incluidas las de las páginas siguientes. En **General → Vista de contenido** puedes elegir imágenes incrustadas o enlaces normales, con o sin líneas en blanco entre ellos. Por defecto, cada imagen se copia como una incrustación en su propia línea, sin líneas en blanco entre imágenes. Las imágenes de las subcarpetas quedan fuera.

Al crear un nodo desde texto seleccionado, revisa su nombre, ubicación y alias. También puedes crear nodos desde enlaces internos que aún no existen en la zona administrada. Las selecciones que cruzan varias celdas de una tabla Markdown se rechazan para proteger la tabla. Por ejemplo, si confirmas el nombre `Trip`, el texto seleccionado pasa a ser el contenido de `Trip/Trip.md` en la ubicación elegida. En la nota original, un enlace a la nueva nota sustituye al texto.

El contenido del nodo muestra la ruta actual y explica los estados vacío, oculto, no gestionado o incompleto. Los botones disponibles permiten abrir un padre válido, revisar las reglas, ejecutar la comprobación de solo lectura o mostrar nodos ocultos durante esta sesión. En los gráficos Canvas, las flechas van al nodo más cercano en esa dirección de la pantalla; Inicio y Fin seleccionan el primer y el último nodo visible.

Si la creación falla después de crear una nota, solo se eliminan los archivos que siguen perteneciendo a esa operación y cuyo contenido no ha cambiado. Las notas abiertas o editadas se conservan. El error indica las rutas restantes y el motivo: guarda y revisa esos archivos antes de decidir si los borras manualmente.

**Crear nodos de carpeta al abrir enlaces sin destino** — Desactivado de forma predeterminada. Al abrir un enlace sin destino dentro del ámbito gestionado, se crean una carpeta y una nota con el mismo nombre. Editar el texto del enlace no crea archivos. Si está activa la creación mediante enlaces en Chrono Notes, las notas periódicas coincidentes tienen prioridad.

## Capturas de pantalla

Las imágenes muestran el contenido de los nodos, el explorador de archivos, el gráfico de nodos y los ajustes de iconos, selección y nombres.

![Panel de contenido con nodos hijos y archivos](https://raw.githubusercontent.com/ZHYX91/obsidian-folder-nodes/main/docs/assets/folder-nodes-contents-en.png)

![Explorador de archivos de Obsidian y estados de los nodos](https://raw.githubusercontent.com/ZHYX91/obsidian-folder-nodes/main/docs/assets/folder-nodes-explorer-en.png)

![Gráfico de nodos con la jerarquía de carpetas](https://raw.githubusercontent.com/ZHYX91/obsidian-folder-nodes/main/docs/assets/folder-nodes-graph-en.png)

![Opciones de iconos y apariencia de los nodos](https://raw.githubusercontent.com/ZHYX91/obsidian-folder-nodes/main/docs/assets/folder-nodes-settings-icons-en.png)

**Ejemplo de ajustes de selección y nombres**

Este ejemplo muestra los ajustes de nombres y alias. La página actual también incluye **Confirmar antes de crear**, activado de forma predeterminada. Al crear desde texto seleccionado, se abre una vista previa independiente del nombre, el destino y los alias del nodo. El texto seleccionado pasa a ser el contenido de la nota nueva.

![Ejemplo de ajustes de selección y nombres](https://raw.githubusercontent.com/ZHYX91/obsidian-folder-nodes/main/docs/assets/folder-nodes-creation-en.png)

## Funciones

Seguirás usando el explorador de archivos normal de Obsidian. Se añaden una barra lateral para ver el contenido de los nodos, el gráfico de nodos, iconos y la ordenación manual de nodos del mismo nivel.

Puedes crear, renombrar, mover, fusionar, ordenar y eliminar nodos completos. Se mantiene el explorador original de Obsidian. El contenido del nodo separa los hijos, el álbum de imágenes estáticas y los demás archivos. Los GIF usan miniaturas fijas; los vídeos y audios no tienen reproductor integrado. El gráfico de nodos conserva la jerarquía de carpetas y permite superponer enlaces entre notas.

## Requisitos y compatibilidad

Se necesita Obsidian 1.12.7 o posterior.

Funciona en escritorio y Android. En Android, las carpetas se mueven mediante menús. La compatibilidad con iOS aún no se ha verificado.

## Ajustes

**General**: idioma, nodos ocultos y página de inicio. **Administración**: exclusiones, organización por lotes, migración y comprobación de solo lectura. **Iconos y apariencia**: herencia, posición y fuente de emojis. **Selección y nombres**: confirmación, alias y reglas de nombres. **Gráfico de nodos**: dimensiones, orientación y rendimiento. Cambiar el idioma no modifica las notas.

De forma predeterminada, el complemento no gestiona `AGENTS.md` ni `CLAUDE.md` en la raíz de la bóveda, ni los archivos Markdown o carpetas cuyo nombre empiece por `.` o `_`. Puedes cambiar estas reglas en los ajustes de gestión.

## Propiedad folder-nodes

```yaml
folder-nodes:
  - order=manual
  - rank=1024
  - hidden=true
```

En la nota de cada nodo, la lista de texto `folder-nodes` guarda las opciones no predeterminadas: `order=manual` activa la ordenación manual de hijos, `rank=N` guarda la posición de ese nodo entre los hijos del mismo nodo superior y `hidden=true` oculta el nodo y sus descendientes administrados. No se escriben valores predeterminados; si no quedan opciones se elimina la propiedad. Los campos antiguos `folderNodeChildrenSort`, `folderNodeSiblingRank` y `folderNodeHidden` siguen siendo legibles. No se migran al iniciar. Actualiza el plugin en todos los dispositivos y revisa la vista previa en «Administración» antes de confirmar.

## Propiedad icon

La propiedad icon de una nota de nodo admite imágenes del almacén, iconos Lucide, caracteres y emojis por orden de preferencia. color: da color a caracteres y Lucide, o actúa como color de reserva. Puedes ver el resultado en los ajustes.

```yaml
icon:
  - "[[Assets/project.svg]]"
  - "lucide:folder-tree"
  - 文
  - "color:#7c3aed"
```

## Limitaciones

La fusión mueve los elementos del directorio de origen al directorio de destino, añade el cuerpo de la nota del nodo de origen al final de la nota de destino y elimina el directorio de origen según la opción de eliminación de archivos elegida en Obsidian.

**Antes de fusionar nodos:** guarda y cierra las notas de origen, destino y todas las notas Markdown que se moverán. La comprobación previa rechaza enlaces relativos admitidos como `../Reference.md` si cambiarían de destino o no se pueden comprobar con seguridad, incluidas las definiciones relativas cuyo destino está en la línea siguiente. No reescribe los enlaces automáticamente. Corrige los enlaces indicados antes de reintentar, conserva una copia recuperable de las notas importantes y revisa enlaces y adjuntos tras una fusión correcta.

Los nodos se identifican por la ruta actual del almacén, no por un ID permanente. README.md, index.md y _A.md no pueden sustituir A/A.md. La fusión se detiene ante conflictos de ruta o frontmatter. No se cargan imágenes remotas ni se crean miniaturas de PDF/vídeo, vistas HEIC/HEIF o reproductores integrados. Android no ofrece arrastrar y soltar como en escritorio. Los gráficos grandes usan Canvas sin perder la jerarquía.

## Privacidad y seguridad

**Ocultar**: hidden=true en la propiedad folder-nodes oculta el nodo y sus descendientes solo en las vistas de Folder Nodes del explorador, el contenido y el gráfico de nodos. La búsqueda y la apertura directa en Obsidian siguen funcionando. **No administrado**: Folder Nodes deja de realizar acciones estructurales sobre estos elementos, pero no los oculta ni los borra.

Mover o eliminar normalmente afecta al archivo o carpeta seleccionados. Sin embargo, renombrar la carpeta o la nota homónima de un nodo completo también sincroniza la otra parte si no hay ambigüedad. Las acciones para el «nodo contenedor» afectan explícitamente al nodo entero. La organización por lotes y la migración de propiedades muestran una vista previa; la comprobación de estado es de solo lectura. Si hay conflictos, la operación se detiene. La eliminación de nodos completos sigue la opción de eliminación de archivos elegida en Obsidian.

Todo se procesa localmente: no se suben notas ni se hacen solicitudes de red. Los enlaces solo se escriben en el portapapeles al pulsar Copiar; el plugin nunca lee el portapapeles. Los ajustes y las reglas de exclusión se guardan en data.json.

## Desarrollo

Para desarrollar se usan Node.js 24.19.0 y npm 11.17.0. Ejecuta `npm ci`, `npm run check` y `npm run release:check`. La documentación técnica completa está disponible en inglés y chino simplificado.

```bash
npm ci
npm run check
npm run release:check
```

## Ayuda

Para preguntas usa [Q&A](https://github.com/ZHYX91/obsidian-folder-nodes/discussions/categories/q-a); para propuestas, [Ideas](https://github.com/ZHYX91/obsidian-folder-nodes/discussions/categories/ideas); para fallos, [GitHub Issues](https://github.com/ZHYX91/obsidian-folder-nodes/issues/new/choose). Indica versiones, sistema y pasos de reproducción, sin divulgar notas o rutas privadas.

## Licencia

[MIT](https://github.com/ZHYX91/obsidian-folder-nodes/blob/main/LICENSE) © ZhengYX
