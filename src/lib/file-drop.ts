import type { DragEvent } from "react";

/** Props that let a box accept a dragged-in file. */
export const fileDropProps = (onFile: (file: File) => void) => ({
  onDragOver: (event: DragEvent) => event.preventDefault(),
  onDrop: (event: DragEvent) => {
    event.preventDefault();
    const file = event.dataTransfer.files[0];
    if (file) onFile(file);
  },
});
