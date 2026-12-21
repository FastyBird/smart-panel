import 'dart:math' as math;

import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

class FixedTileSizeGridItem extends StatelessWidget {
  final Widget child;
  final int mainAxisIndex;
  final int crossAxisIndex;
  final int mainAxisCellCount;
  final int crossAxisCellCount;

  const FixedTileSizeGridItem({
    super.key,
    required this.child,
    required this.mainAxisIndex,
    required this.crossAxisIndex,
    this.mainAxisCellCount = 1,
    this.crossAxisCellCount = 1,
  });

  @override
  Widget build(BuildContext context) {
    return child;
  }
}

class FixedTileSizeGrid extends StatelessWidget {
  final List<FixedTileSizeGridItem> children;

  final double? unitSize;

  /// Space between the cells, in logical px.
  final double spacing;

  final Alignment alignment;

  const FixedTileSizeGrid({
    super.key,
    required this.children,
    this.unitSize,
    this.spacing = 0,
    this.alignment = Alignment.topLeft,
  });

  @override
  Widget build(BuildContext context) {
    return Consumer<ScreenService>(builder: (
      context,
      screenService,
      _,
    ) {
      return LayoutBuilder(
        builder: (context, constraints) {
          final containerWidth = constraints.maxWidth;
          final containerHeight = constraints.maxHeight;

          // Optimal tile width from configuration
          final optimalUnitSize = unitSize ?? screenService.unitSize;

          final int crossAxisCount = math.max(
            1,
            (containerWidth / optimalUnitSize).floor(),
          );
          final int mainAxisCount = math.max(
            1,
            (containerHeight / optimalUnitSize).floor(),
          );

          final tileWidth =
              (containerWidth - (crossAxisCount - 1) * spacing) /
                  crossAxisCount;
          final tileHeight =
              (containerHeight - (mainAxisCount - 1) * spacing) / mainAxisCount;

          return Stack(
            children: children
                .map((item) {
                  if (item.mainAxisIndex > mainAxisCount ||
                      item.crossAxisIndex > crossAxisCount) {
                    return null;
                  }

                  // A tile that reaches past the grid ends at its edge.
                  final columns = math.min(
                    item.crossAxisCellCount,
                    crossAxisCount - item.crossAxisIndex + 1,
                  );
                  final rows = math.min(
                    item.mainAxisCellCount,
                    mainAxisCount - item.mainAxisIndex + 1,
                  );

                  return Positioned(
                    top: (item.mainAxisIndex - 1) * (tileHeight + spacing),
                    left: (item.crossAxisIndex - 1) * (tileWidth + spacing),
                    width: columns * tileWidth + (columns - 1) * spacing,
                    height: rows * tileHeight + (rows - 1) * spacing,
                    child: item,
                  );
                })
                .whereType<Positioned>()
                .toList(),
          ).applyAlignment(
            alignment,
            containerWidth,
            containerHeight,
          );
        },
      );
    });
  }
}

// Extension for alignment adjustment
extension AlignmentExtension on Stack {
  Widget applyAlignment(
    Alignment alignment,
    double boxWidth,
    double boxHeight,
  ) {
    final double dx;
    final double dy;

    if (alignment == Alignment.topLeft) {
      return this;
    }

    if (alignment.x == -1.0) {
      dx = 0; // Align left
    } else if (alignment.x == 1.0) {
      dx = boxWidth - boxWidth; // Align right
    } else {
      dx = 0; // Center horizontally
    }

    if (alignment.y == -1.0) {
      dy = 0; // Align top
    } else if (alignment.y == 1.0) {
      dy = boxHeight - boxHeight; // Align bottom
    } else {
      dy = 0; // Center vertically
    }

    return Transform.translate(
      offset: Offset(dx, dy),
      child: this,
    );
  }
}
