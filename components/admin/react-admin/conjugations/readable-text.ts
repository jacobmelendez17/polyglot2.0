/**
 * Text that tells a person something is primary text. The muted color
 * (`text.secondary`, the `--text-muted` token) reads about 2.7:1 on the light
 * page, under the 4.5:1 that ui-context.md asks for, and a field label or a
 * note is not decoration. Hierarchy comes from size and weight instead. A state
 * keeps its own color: an error is the error color, and a disabled field is
 * exempt.
 */
export const readableText = { color: "text.primary" } as const;

/** A `TextField`'s label and helper text in {@link readableText}; spread into its `slotProps`. */
export const readableFieldSlots = {
  inputLabel: { sx: readableText },
  formHelperText: { sx: readableText },
} as const;

/**
 * The red of the error color is the wrong color for *text* (about 3.2:1 on the
 * light page), so a destructive button keeps neutral text and shows the red as
 * its outline, which only needs 3:1.
 */
export const destructiveOutlineSx = { borderColor: "error.main" } as const;
