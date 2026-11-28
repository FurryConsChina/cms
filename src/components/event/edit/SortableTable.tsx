import { createContext, useContext, type CSSProperties, type HTMLAttributes } from "react";
import { Accessibility } from "@dnd-kit/dom";
import { arrayMove } from "@dnd-kit/helpers";
import { DragDropProvider, type DragEndEvent, type DragOverEvent } from "@dnd-kit/react";
import { isSortable, useSortable } from "@dnd-kit/react/sortable";
import { IconGripVertical } from "@tabler/icons-react";
import { Table, type TableProps } from "antd";

const accessibility = Accessibility.configure({
  screenReaderInstructions: {
    draggable: "按空格键开始排序，用方向键移动，再按空格键确认，按 Esc 取消。",
  },
  announcements: {
    dragstart: () => "已开始拖拽排序。",
    dragover: ({ operation: { source } }: DragOverEvent) =>
      isSortable(source) ? `移动到第 ${source.index + 1} 行。` : undefined,
    dragend: ({ canceled }: DragEndEvent) => (canceled ? "已取消排序。" : "排序已更新。"),
  },
});

interface RowHandleContextValue {
  handleRef?: (element: HTMLElement | null) => void;
  disabled?: boolean;
}

const RowHandleContext = createContext<RowHandleContextValue>({});
const SortableIdsContext = createContext<{ ids: string[]; disabled: boolean }>({
  ids: [],
  disabled: false,
});

export function DragHandle() {
  const { handleRef, disabled } = useContext(RowHandleContext);
  return (
    <span
      ref={handleRef}
      aria-label="拖拽排序"
      title={disabled ? "排序保存中" : "拖动调整顺序"}
      style={{
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 4,
        color: disabled ? "#bfbfbf" : "#8c8c8c",
        cursor: disabled ? "not-allowed" : "grab",
        touchAction: "none",
      }}
    >
      <IconGripVertical size={16} />
    </span>
  );
}

interface SortableRowProps extends HTMLAttributes<HTMLTableRowElement> {
  "data-row-key"?: string;
}

function SortableRow({ style, children, ...props }: SortableRowProps) {
  const rowKey = props["data-row-key"] ?? "";
  const { ids, disabled } = useContext(SortableIdsContext);
  const index = ids.indexOf(rowKey);
  const sortable = useSortable({
    id: rowKey || `row-${index}`,
    index: Math.max(0, index),
    disabled: disabled || index < 0,
  });

  const mergedStyle: CSSProperties = {
    ...style,
    opacity: sortable.isDragging ? 0.55 : undefined,
    position: sortable.isDragging ? "relative" : undefined,
    zIndex: sortable.isDragging ? 10 : undefined,
  };

  return (
    <RowHandleContext.Provider value={{ handleRef: sortable.handleRef, disabled }}>
      <tr ref={sortable.ref} style={mergedStyle} {...props}>
        {children}
      </tr>
    </RowHandleContext.Provider>
  );
}

export default function SortableTable<T extends { id: string }>({
  sortable,
  sortDisabled = false,
  onReorder,
  dataSource = [],
  columns = [],
  ...tableProps
}: TableProps<T> & {
  sortable: boolean;
  sortDisabled?: boolean;
  onReorder: (nextRecords: T[]) => void;
}) {
  const records = [...dataSource];
  const ids = records.map((item) => item.id);

  const handleDragEnd = ({ canceled, operation: { source } }: DragEndEvent) => {
    if (canceled || !isSortable(source) || source.initialIndex === source.index) return;
    if (source.initialIndex < 0 || source.index < 0) return;
    onReorder(arrayMove(records, source.initialIndex, source.index));
  };

  const mergedColumns = sortable
    ? [
        {
          title: "",
          key: "__drag_handle__",
          width: 44,
          align: "center" as const,
          render: () => <DragHandle />,
        },
        ...columns,
      ]
    : columns;

  if (!sortable) {
    return <Table<T> rowKey="id" dataSource={records} columns={columns} {...tableProps} />;
  }

  return (
    <SortableIdsContext.Provider value={{ ids, disabled: sortDisabled }}>
      <DragDropProvider
        onDragEnd={handleDragEnd}
        plugins={(defaults) => [...defaults, accessibility]}
      >
        <Table<T>
          rowKey="id"
          dataSource={records}
          columns={mergedColumns}
          components={{ body: { row: SortableRow } }}
          {...tableProps}
        />
      </DragDropProvider>
    </SortableIdsContext.Provider>
  );
}
